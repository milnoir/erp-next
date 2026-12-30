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
test('#1210 a global question is added to chosen destinations in one step, skipping those that already have it',async()=>{
  const faq=[{id:'faq-1',question:'Tarifs enfants ?',answer:'<p>-20 %</p>'}];
  api.catalogue.mockResolvedValue({version:'v1',canManage:true,faq});
  api.catalogueTargets=jest.fn().mockResolvedValue([{id:8,title:'Atlas',status:'publish',has:false},{id:9,title:'Côte',status:'draft',has:true},{id:10,title:'Désert',status:'private',has:false}]);
  api.assignCatalogue=jest.fn().mockResolvedValue({added:1,skipped:0,failed:[]});
  await open({kind:'faq'});
  dialog.querySelector('.destination-catalogue-share').click();await tick();
  expect(api.catalogueTargets).toHaveBeenCalledWith(7,'faq-1');
  expect(dialog.querySelector('[data-catalogue-form]').hidden).toBe(true);
  expect(dialog.textContent).toContain('Toutes les autres destinations (2)');
  const has=dialog.querySelector('input[value="9"]');expect(has.disabled).toBe(true);expect(has.checked).toBe(true);
  const chosen=dialog.querySelector('input[value="selected"]');chosen.checked=true;chosen.dispatchEvent(new Event('change',{bubbles:true}));
  expect(dialog.querySelector('[data-assign-picker]').hidden).toBe(false);
  const filter=dialog.querySelector('[data-assign-filter]');filter.value='desert';filter.dispatchEvent(new Event('input',{bubbles:true}));
  expect(dialog.querySelector('input[value="8"]').closest('li').hidden).toBe(true);expect(dialog.querySelector('input[value="10"]').closest('li').hidden).toBe(false);
  dialog.querySelector('[data-assign-submit]').click();await tick();
  expect(api.assignCatalogue).not.toHaveBeenCalled();expect(dialog.querySelector('[data-assign-result]').textContent).toBe('Choisissez au moins une destination.');
  dialog.querySelector('input[value="10"]').checked=true;dialog.querySelector('[data-assign-submit]').click();await tick();await tick();
  expect(confirm).toHaveBeenLastCalledWith('Ajouter cette question à 1 destination ?',expect.stringContaining('suivra la question globale'));
  expect(api.assignCatalogue).toHaveBeenCalledWith(7,{key:'faq-1',scope:'selected',ids:[10],version:'v1'},{claims:{7:{token:'actual-claim',revision:3}}});
  expect(dialog.querySelector('[data-assign-result]').textContent).toBe('Ajoutée à 1 destination.');
  dialog.querySelector('[data-assign-back]').click();
  expect(dialog.querySelector('[data-catalogue-form]').hidden).toBe(false);expect(document.activeElement.classList.contains('destination-catalogue-share')).toBe(true);
});
test('#1210 adding to all other destinations reports skipped and failed destinations',async()=>{
  api.catalogue.mockResolvedValue({version:'v1',canManage:true,faq:[{id:'faq-1',question:'Q ?',answer:'A'}]});
  api.catalogueTargets=jest.fn().mockResolvedValue([{id:8,title:'Atlas',status:'publish',has:false},{id:9,title:'Côte',status:'publish',has:false}]);
  api.assignCatalogue=jest.fn().mockResolvedValue({added:1,skipped:1,failed:[{id:9,title:'Côte'}]});
  await open({kind:'faq'});dialog.querySelector('.destination-catalogue-share').click();await tick();
  dialog.querySelector('[data-assign-submit]').click();await tick();await tick();
  expect(api.assignCatalogue).toHaveBeenCalledWith(7,{key:'faq-1',scope:'all',ids:[],version:'v1'},expect.any(Object));
  expect(dialog.querySelector('[data-assign-result]').textContent).toBe('Ajoutée à 1 destination. 1 l’avait déjà. Échec sur : Côte. Réessayez.');
});
const bank=(over={})=>({items:[{value:'Rabat',listed:true,destinations:2,bookings:5,contacts:1},{value:'Fès',listed:true,destinations:0,bookings:0,contacts:0},{value:'RABAT',listed:false,destinations:0,bookings:3,contacts:0}],undo:null,...over});
function departureBank(){
  api.catalogue.mockResolvedValue({version:'v1',canManage:true,departures:[{value:'Rabat',label:'Rabat'},{value:'Fès',label:'Fès'}]});
  api.catalogueDepartures=jest.fn().mockResolvedValue(bank());
}
const row=key=>[...dialog.querySelectorAll('.destination-catalogue-row')].find(node=>node.dataset.key===key);
test('#1859 departures show their use, and a merge replaces the name everywhere after a confirmation',async()=>{
  departureBank();api.mutateCatalogue.mockResolvedValue({version:'v2',canManage:true,departures:[{value:'Fès',label:'Fès'}],renamed:['Rabat','Fès']});
  await open();expect(row('Rabat').textContent).toContain('2\u00a0destinations · 5\u00a0réservations · 1\u00a0client');expect(row('Fès').textContent).toContain('Non utilisé');
  expect(dialog.querySelector('.destination-catalogue-others').textContent).toBe('Hors liste');expect(row('RABAT').querySelector('.icon-button')).toBeNull();
  row('Rabat').querySelector('.destination-catalogue-share').click();await tick();
  expect(dialog.querySelector('form').hidden).toBe(true);expect([...dialog.querySelectorAll('[data-merge-target] option')].map(node=>node.value)).toEqual(['','Fès']);
  dialog.querySelector('[data-merge-submit]').click();await tick();expect(confirm).not.toHaveBeenCalled();expect(dialog.querySelector('[data-assign-result]').textContent).toBe('Choisissez un lieu de départ.');
  dialog.querySelector('[data-merge-target]').value='Fès';dialog.querySelector('[data-merge-submit]').click();await tick();await tick();
  expect(confirm).toHaveBeenCalledWith('Fusionner « Rabat » avec « Fès » ?','2\u00a0destinations · 5\u00a0réservations · 1\u00a0client.');
  expect(api.mutateCatalogue).toHaveBeenCalledWith(7,{kind:'departures',operation:'merge',key:'Rabat',to:'Fès',version:'v1'},{claims:{7:{token:'actual-claim',revision:3}}});
  expect(dialog.querySelector('form').hidden).toBe(false);dialog.querySelector('[data-catalogue-close]').click();await expect(done).resolves.toMatchObject({version:'v2',renames:[['Rabat','Fès']]});
});
test('#1859 a refused merge confirmation writes nothing and keeps the chosen replacement',async()=>{
  departureBank();confirm.mockResolvedValue(false);await open();row('RABAT').querySelector('.destination-catalogue-share').click();await tick();
  dialog.querySelector('[data-merge-target]').value='Rabat';dialog.querySelector('[data-merge-submit]').click();await tick();
  expect(api.mutateCatalogue).not.toHaveBeenCalled();expect(dialog.querySelector('[data-merge-target]').value).toBe('Rabat');expect(dialog.querySelector('[data-merge-target]').disabled).toBe(false);
});
test('#1859 deleting a departure still in use offers a replacement instead',async()=>{
  departureBank();api.catalogueUsage.mockResolvedValue({count:2,items:[{id:8,title:'Atlas'}],bookings:5,contacts:1});await open();
  row('Rabat').querySelector('.icon-button').click();await tick();await tick();
  expect(confirm).not.toHaveBeenCalled();expect(api.mutateCatalogue).not.toHaveBeenCalled();expect(dialog.textContent).toContain('Ce lieu est encore utilisé. Choisissez son remplaçant.');expect(dialog.querySelector('[data-merge-target]')).not.toBeNull();
});
test('#1859 the latest change can be undone from the list',async()=>{
  departureBank();api.catalogueDepartures.mockResolvedValue(bank({undo:{id:'change-1',from:'fes',to:'Fès'}}));api.mutateCatalogue.mockResolvedValue({version:'v2',canManage:true,departures:[{value:'fes',label:'fes'}],renamed:['Fès','fes']});
  await open();const undo=dialog.querySelector('.destination-catalogue-undo');expect(undo.textContent).toContain('Annuler : « fes » → « Fès »');undo.click();await tick();await tick();
  expect(api.mutateCatalogue).toHaveBeenCalledWith(7,{kind:'departures',operation:'undo',key:'change-1',version:'v1'},expect.any(Object));
});
