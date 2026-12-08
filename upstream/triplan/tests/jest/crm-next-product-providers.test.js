// Applicable providers of one product (#643 activities, #644 destinations): the shared checklist.
const fs=require('fs'),path=require('path');
const flush=async()=>{for(let i=0;i<12;i++)await Promise.resolve();};
const rows=()=>[{id:1,name:'Hôtel Étoile',group:'Hébergement',checked:false,mode:'selected',active:true,version:'a'},{id:2,name:'Bus Atlas',group:'Transport',checked:false,mode:'all',active:false,version:'b'}];
const change=(node,checked)=>{node.checked=checked;node.dispatchEvent(new Event('change',{bubbles:true}));};
let body;
beforeEach(()=>{window.eval(fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next/product-providers.js'),'utf8'));document.body.innerHTML='<div></div>';body=document.body.firstElementChild;});
afterEach(()=>{delete window.TriplanNextProductProviders;document.body.replaceChildren();});

test('loads the rows by type, folds accents in the search and focuses it',async()=>{
  const onChange=jest.fn(),editor=window.TriplanNextProductProviders.open(body,{load:async()=>rows(),save:jest.fn(),exception:'Exception pour cette destination',onChange});
  expect(editor.busy()).toBe(true);expect(body.textContent).toContain('Chargement des prestataires…');
  await editor.ready;
  expect(editor.busy()).toBe(false);expect(onChange).toHaveBeenCalled();expect(editor.changed()).toBe(false);
  expect([...body.querySelectorAll('legend')].map(node=>node.textContent)).toEqual(['Hébergement','Transport']);
  expect(body.querySelector('[data-provider-id="2"]').closest('label').textContent).toBe('Bus AtlasInactif · Exception pour cette destination');
  expect(body.querySelector('[data-provider-count]').textContent).toBe('0 applicable(s) sur 2.');expect(document.activeElement).toBe(body.querySelector('[data-provider-search]'));
  const search=body.querySelector('[data-provider-search]');search.value='etoile';search.dispatchEvent(new Event('input',{bubbles:true}));
  expect([...body.querySelectorAll('[data-provider-id]')].map(node=>node.dataset.providerId)).toEqual(['1']);
  search.value='zzz';search.dispatchEvent(new Event('input',{bubbles:true}));expect(body.textContent).toContain('Aucun prestataire trouvé.');
});

test('writes one box at a time with the provider version, keeps the box on a refusal and gives its focus back',async()=>{
  let resolve;const save=jest.fn(()=>new Promise(done=>{resolve=done;}));
  const editor=window.TriplanNextProductProviders.open(body,{load:async()=>rows(),save,exception:'Exception'});await editor.ready;
  let box=body.querySelector('[data-provider-id="1"]');box.focus();change(box,true);
  expect(save).toHaveBeenCalledWith(expect.objectContaining({id:1,version:'a'}),true);expect(editor.busy()).toBe(true);expect(box.disabled).toBe(true);
  expect(body.querySelector('[data-provider-status]').textContent).toBe('Enregistrement…');
  resolve({checked:true,mode:'selected',version:'a2'});await flush();
  box=body.querySelector('[data-provider-id="1"]');expect(box.checked).toBe(true);expect(box.disabled).toBe(false);expect(document.activeElement).toBe(box);
  expect(editor.busy()).toBe(false);expect(editor.changed()).toBe(true);expect(body.querySelector('[data-provider-count]').textContent).toBe('1 applicable(s) sur 2.');
  save.mockRejectedValueOnce(Object.assign(Error('L’applicabilité a changé. Rechargez la liste avant de réessayer.'),{status:409}));
  change(box,false);await flush();
  expect(save.mock.calls[1][0].version).toBe('a2');expect(body.querySelector('[data-provider-id="1"]').checked).toBe(true);
  const status=body.querySelector('[data-provider-status]');expect(status.getAttribute('role')).toBe('alert');expect(status.textContent).toBe('L’applicabilité a changé. Rechargez la liste avant de réessayer.');
});

test('a lock or a lost right leaves every box unchanged',async()=>{
  let allowed=true;const save=jest.fn(),editor=window.TriplanNextProductProviders.open(body,{load:async()=>rows(),save,allowed:()=>allowed});await editor.ready;
  editor.lock(true);expect([...body.querySelectorAll('[data-provider-id]')].every(node=>node.disabled)).toBe(true);
  editor.lock(false);expect(body.querySelector('[data-provider-id="1"]').disabled).toBe(false);
  allowed=false;const box=body.querySelector('[data-provider-id="1"]');change(box,true);
  expect(box.checked).toBe(false);expect(save).not.toHaveBeenCalled();
});

test('a failed read says why and shows no list; a closed checklist ignores late answers',async()=>{
  const failed=window.TriplanNextProductProviders.open(body,{load:async()=>{throw Error('Accès refusé.');},save:jest.fn()});await failed.ready;
  const status=body.querySelector('[data-provider-status]');expect(failed.busy()).toBe(false);expect(status.getAttribute('role')).toBe('alert');expect(status.textContent).toBe('Accès refusé.');
  expect(body.querySelector('[data-provider-list]').children).toHaveLength(0);
  let answer;const onChange=jest.fn(),late=window.TriplanNextProductProviders.open(body,{load:()=>new Promise(done=>{answer=done;}),save:jest.fn(),onChange});
  late.destroy();answer(rows());await late.ready;
  expect(body.querySelector('[data-provider-id]')).toBeNull();expect(onChange).not.toHaveBeenCalled();
});
