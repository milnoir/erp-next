/** Edition « Appels avant le départ » block (#836): the accompagnateur's calls before the trip, read-only. */
const fs=require('fs');
const path=require('path');
const read=name=>fs.readFileSync(path.join(__dirname,'../../assets/crm-next',name),'utf8');
const settle=async()=>{for(let i=0;i<12;i++)await Promise.resolve();};
const context=(extra={})=>({
  clients:[{lead_id:63,nom:'Ali <b>Zerouali</b>',appele:false},{lead_id:61,nom:'Sara Chihab',appele:true}],
  prestataires:[
    {role:'transport',nom:'Atlas Bus',appele:true,par:'Omar Guide',recorded_at:'2026-12-10T18:00:00+01:00'},
    {role:'guide',nom:'Imsouane Surf',appele:false,par:'',recorded_at:''}],
  totaux:{clients:2,clients_appeles:1,prestataires:2,prestataires_appeles:1},...extra});
const record=(extra={})=>({id:91,trashed:false,revisions:{91:4},...extra});
let host,data,controller;

beforeEach(()=>{
  document.body.innerHTML='<section class="card" data-host></section>';host=document.querySelector('[data-host]');
  window.TriplanNextConfig={fieldProgramme:true};
  data={fieldCalls:jest.fn(async()=>context())};
  window.eval(read('edition-field-calls.js'));
});
afterEach(()=>{controller?.destroy();controller=null;delete window.TriplanNextConfig;});
const mount=async(value=record())=>{controller=window.TriplanNextEditionCalls.mount(host,value,{data});await settle();return controller;};

test('the office sees how the calls are going: each provider with who called and when, the clients still to call',async()=>{
  await mount();
  expect(data.fieldCalls).toHaveBeenCalledWith(91);
  expect(host.classList.contains('edition-cash')).toBe(true);
  expect(host.querySelector('h3').textContent).toBe('Appels avant le départ');
  expect([...host.querySelectorAll('.edition-cash-facts dd')].map(node=>node.textContent)).toEqual(['1 / 2','1 / 2']);
  const [atlas,surf]=host.querySelectorAll('.edition-cash-entry');
  expect(atlas.querySelector('.edition-calls-done').textContent.trim()).toBe('Appelé');
  // The time is the browser's local time.
  expect(atlas.querySelector('small').textContent).toBe('Transport · Omar Guide · '+new Date('2026-12-10T18:00:00+01:00').toLocaleString('fr-FR',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}));
  expect(surf.querySelector('.edition-calls-todo').textContent).toBe('À appeler');
  expect(surf.querySelector('small').textContent).toBe('Guide');
  // Only the clients not called yet; names are escaped.
  expect([...host.querySelectorAll('.edition-cash-owing li')].map(node=>node.textContent)).toEqual(['Ali <b>Zerouali</b>']);
});

test('everyone called, many clients folded behind a button that keeps its focus',async()=>{
  data.fieldCalls.mockResolvedValueOnce(context({clients:[{lead_id:61,nom:'Sara Chihab',appele:true}],prestataires:[]}));
  await mount();
  expect(host.querySelector('.edition-cash-done').textContent).toContain('Tous les clients ont été appelés.');
  expect(host.querySelector('.edition-cash-entries')).toBeNull();
  controller.destroy();host.replaceChildren();

  const clients=Array.from({length:10},(_,index)=>({lead_id:10+index,nom:'Client '+String(index).padStart(2,'0'),appele:false}));
  data.fieldCalls.mockResolvedValueOnce(context({clients}));
  await mount();
  expect(host.querySelectorAll('.edition-cash-owing li')).toHaveLength(8);
  const more=host.querySelector('[data-eap-action="more"]');
  expect(more.textContent).toBe('Voir les 10 clients');expect(more.getAttribute('aria-expanded')).toBe('false');
  more.focus();more.click();
  expect(host.querySelectorAll('.edition-cash-owing li')).toHaveLength(10);
  expect(document.activeElement.dataset.eapAction).toBe('more');expect(document.activeElement.getAttribute('aria-expanded')).toBe('true');
});

test('nobody to call, an unavailable server and the module switched off',async()=>{
  data.fieldCalls.mockResolvedValueOnce({clients:[],prestataires:[],totaux:{clients:0,clients_appeles:0,prestataires:0,prestataires_appeles:0}});
  await mount();
  expect(host.textContent).toContain('Aucun client ni prestataire à appeler.');
  controller.destroy();host.replaceChildren();

  data.fieldCalls.mockRejectedValueOnce(new Error('Accès refusé.'));
  await mount();
  expect(host.textContent).toContain('Accès refusé.');
  host.querySelector('[data-eap-action="retry"]').click();await settle();
  expect(host.querySelectorAll('.edition-cash-entry')).toHaveLength(2);
  controller.destroy();host.replaceChildren();data.fieldCalls.mockClear();

  window.TriplanNextConfig={fieldProgramme:false};
  await mount();
  expect(host.hidden).toBe(true);expect(data.fieldCalls).not.toHaveBeenCalled();
});

test('a field tick moves the edition revision: the block reloads quietly, otherwise it does not call again',async()=>{
  await mount();
  controller.sync(record());await settle();
  expect(data.fieldCalls).toHaveBeenCalledTimes(1);
  data.fieldCalls.mockResolvedValueOnce(context({totaux:{clients:2,clients_appeles:2,prestataires:2,prestataires_appeles:1}}));
  controller.sync(record({revisions:{91:5}}));
  expect(host.querySelector('.edition-cash-facts')).not.toBeNull();
  await settle();
  expect(data.fieldCalls).toHaveBeenCalledTimes(2);
  expect(host.querySelector('.edition-cash-facts dd').textContent).toBe('2 / 2');
});
