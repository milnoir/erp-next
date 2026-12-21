const fs=require('fs');
const path=require('path');
const read=name=>fs.readFileSync(path.join(__dirname,'../../assets/crm-next',name),'utf8');
const settle=async()=>{for(let i=0;i<8;i++)await Promise.resolve();};
const tick=()=>new Promise(resolve=>setTimeout(resolve,0));
const choices=[{id:11,label:'Cascades d’Ouzoud'},{id:10,label:'Toubkal Challenge'}];
const context=(extra={})=>({destination:null,editable:true,choices,version:'0',...extra});
const record=(extra={})=>({id:42,pipeline:'business',trashed:false,readOnly:true,...extra});
let host,request;

beforeEach(()=>{
  document.body.innerHTML='<div data-host></div>';host=document.querySelector('[data-host]');
  request=jest.fn(async()=>context());
  delete window.TriplanNextTripLink;window.eval(read('lead-trip-link.js'));
});

test('« Même expérience que » reads its own context on YouVIP and Business requests only (#1442)',async()=>{
  window.TriplanNextTripLink.mount(host,record(),{request});
  expect(host.textContent).toContain('Chargement…');
  await settle();
  expect(request).toHaveBeenCalledWith('triplan_next_trip_link',{operation:'context',lead_id:42});
  expect(host.querySelector('.value-field').textContent).toBe('Aucune');
  // Editable even though the request itself is read-only here (an organisateur): the server decides.
  expect(host.querySelector('[data-trip-link="edit"]').getAttribute('aria-label')).toBe('Modifier le lien « Même expérience que »');

  const other=document.createElement('div');document.body.append(other);request.mockClear();
  window.TriplanNextTripLink.mount(other,record({pipeline:'group'}),{request});await settle();
  expect(other.hidden).toBe(true);expect(request).not.toHaveBeenCalled();
});

test('a read-only context shows the destination without any control',async()=>{
  request.mockResolvedValue(context({destination:{id:10,label:'Toubkal Challenge'},editable:false,choices:[],version:'10'}));
  window.TriplanNextTripLink.mount(host,record({pipeline:'vip'}),{request});await settle();
  expect(host.querySelector('.value-field').textContent).toBe('Toubkal Challenge');
  expect(host.querySelector('button')).toBeNull();
});

test('choosing a destination saves it with the version read, then shows it',async()=>{
  const notify=jest.fn(),onChange=jest.fn();
  const controller=window.TriplanNextTripLink.mount(host,record(),{request,notify,onChange});await settle();
  host.querySelector('[data-trip-link="edit"]').click();
  const select=host.querySelector('[data-trip-link-select]');
  expect([...select.options].map(option=>[option.value,option.textContent])).toEqual([['0','Aucune'],['11','Cascades d’Ouzoud'],['10','Toubkal Challenge']]);
  await tick();expect(document.activeElement).toBe(select);
  expect(controller.hasDraft()).toBe(false);
  select.value='10';expect(controller.hasDraft()).toBe(true);
  request.mockResolvedValueOnce(context({destination:{id:10,label:'Toubkal Challenge'},version:'10'}));
  host.querySelector('[data-trip-link="save"]').click();await settle();
  expect(request).toHaveBeenLastCalledWith('triplan_next_trip_link',{operation:'save',lead_id:42,destination:'10',version:'0'});
  expect(host.querySelector('.value-field').textContent).toBe('Toubkal Challenge');
  expect(notify).toHaveBeenCalledWith('Lien enregistré : Toubkal Challenge.');
  expect(onChange).toHaveBeenCalled();
  expect(document.activeElement).toBe(host.querySelector('[data-trip-link="edit"]'));
});

test('a link changed elsewhere is read again and the message stays',async()=>{
  window.TriplanNextTripLink.mount(host,record(),{request});await settle();
  host.querySelector('[data-trip-link="edit"]').click();
  host.querySelector('[data-trip-link-select]').value='11';
  request.mockRejectedValueOnce(Object.assign(new Error('Ce lien a changé. Relisez la demande avant de réessayer.'),{status:409}));
  request.mockResolvedValueOnce(context({destination:{id:10,label:'Toubkal Challenge'},version:'10'}));
  host.querySelector('[data-trip-link="save"]').click();await settle();await settle();
  expect(request).toHaveBeenLastCalledWith('triplan_next_trip_link',{operation:'context',lead_id:42});
  expect(host.querySelector('.value-field').textContent).toBe('Toubkal Challenge');
  expect(host.querySelector('.trip-link-feedback').textContent).toBe('Ce lien a changé. Relisez la demande avant de réessayer.');
  expect(host.querySelector('.trip-link-feedback').getAttribute('role')).toBe('alert');
});

test('a failed save keeps the pick and returns to the list for a retry',async()=>{
  const controller=window.TriplanNextTripLink.mount(host,record(),{request});await settle();
  host.querySelector('[data-trip-link="edit"]').click();await tick();
  host.querySelector('[data-trip-link-select]').value='10';
  request.mockRejectedValueOnce(new Error('Connexion impossible. Réessayez.'));
  host.querySelector('[data-trip-link="save"]').click();
  // While it saves, the list shows the pick (disabled), not the stored value.
  expect(host.querySelector('[data-trip-link-select]').disabled).toBe(true);
  expect(host.querySelector('[data-trip-link-select]').value).toBe('10');
  await settle();await tick();
  const select=host.querySelector('[data-trip-link-select]');
  expect(select.value).toBe('10');expect(select.disabled).toBe(false);
  expect(document.activeElement).toBe(select);
  expect(controller.hasDraft()).toBe(true);
  expect(host.querySelector('.trip-link-feedback').textContent).toBe('Connexion impossible. Réessayez.');
  request.mockResolvedValueOnce(context({destination:{id:10,label:'Toubkal Challenge'},version:'10'}));
  host.querySelector('[data-trip-link="save"]').click();await settle();
  expect(request).toHaveBeenLastCalledWith('triplan_next_trip_link',{operation:'save',lead_id:42,destination:'10',version:'0'});
  expect(host.querySelector('.value-field').textContent).toBe('Toubkal Challenge');
  // A new edit starts from the stored value.
  host.querySelector('[data-trip-link="edit"]').click();
  expect(host.querySelector('[data-trip-link-select]').value).toBe('10');
});

test('Escape and cancel leave the link unchanged without a request',async()=>{
  window.TriplanNextTripLink.mount(host,record(),{request});await settle();request.mockClear();
  host.querySelector('[data-trip-link="edit"]').click();
  host.querySelector('[data-trip-link-select]').dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
  expect(host.querySelector('[data-trip-link-select]')).toBeNull();
  host.querySelector('[data-trip-link="edit"]').click();host.querySelector('[data-trip-link="cancel"]').click();
  expect(host.querySelector('.value-field').textContent).toBe('Aucune');
  expect(request).not.toHaveBeenCalled();
});

test('with CRM Next\'s own dropdown, focus goes to it; Escape from the buttons returns to the pen',async()=>{
  // The real controls: they hide the select and add their dropdown through a MutationObserver, after render.
  window.matchMedia=()=>({matches:false,addEventListener:()=>{}});
  window.jQuery=()=>({daterangepicker(){return this;},data:()=>({}),off(){return this;},on(){return this;}});
  window.eval(read('vendor/reservation-dropdown.js'));window.eval(read('controls.js'));
  window.TriplanNextTripLink.mount(host,record(),{request});await settle();
  host.querySelector('[data-trip-link="edit"]').click();await tick();
  const select=host.querySelector('[data-trip-link-select]'),toggle=host.querySelector('.choice-control .dropdown-toggle');
  expect(select.classList.contains('choice-native-hidden')).toBe(true);
  expect(document.activeElement).toBe(toggle);
  expect(toggle.getAttribute('aria-label')).toBe('Même expérience que');
  // The dropdown keeps Escape on its own button (it closes its menu there), so Escape cancels from the buttons.
  host.querySelector('[data-trip-link="cancel"]').dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
  expect(host.querySelector('[data-trip-link-select]')).toBeNull();
  expect(document.activeElement).toBe(host.querySelector('[data-trip-link="edit"]'));
  expect(request).toHaveBeenCalledTimes(1);
});

test('the request card places the block and the record mounts it',()=>{
  const app=read('app.js');
  expect(app).toContain("const tripLink='<div class=\"trip-link\" data-next-trip-link></div>'");
  expect(app.match(/return body\+tripLink\+/g)).toHaveLength(2);
  expect(app).toContain("['tripLink','[data-next-trip-link]',window.TriplanNextTripLink]");
  expect(read('index.html')).toContain('<script defer src="lead-trip-link.js"></script>');
});
