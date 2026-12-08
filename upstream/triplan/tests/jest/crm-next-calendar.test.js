/* Calendar module (#1116): the « Agenda » page and its requests (calendar-data.js, calendar-page.js). */
const fs=require('fs'),path=require('path');
const bundle=name=>window.eval(fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next',name),'utf8'));
const settle=async()=>{for(let i=0;i<10;i++)await Promise.resolve();};
let host,controller,options,calendar,data,notify,modal,matches;

class Calendar{
  constructor(node,opts){options=opts;calendar=this;this.events=[];this.view={type:opts.initialView,currentStart:new Date(2026,11,1),currentEnd:new Date(2027,0,1),title:'décembre 2026'};this.changeView=jest.fn(type=>{this.view.type=type;});}
  render(){options.datesSet({view:this.view,start:new Date(2026,10,30),end:new Date(2027,0,11)});}
  batchRendering(fn){fn();}removeAllEvents(){this.events=[];}addEventSource(list){this.events=list;}destroy(){}updateSize(){}prev(){}next(){}today(){}
}
const CONFIG={sources:[{key:'events',label:'Événements',color:'#3960b0',icon:'calendar-day'},{key:'tasks',label:'Tâches',color:'#f2c94c',icon:'list-check'}],
  members:[{id:17,name:'Sara Test'},{id:18,name:'Omar Test'}],userId:17,today:'2026-12-08'};
const ITEMS=[{id:'events:5',source:'events',event:5,title:'Réunion',start:'2026-12-08T10:00',end:'2026-12-08T11:00',allDay:false,url:'',color:'',details:[],editable:true},
  {id:'tasks:4',source:'tasks',event:0,title:'Relancer <client>',start:'2026-12-09',end:'',allDay:true,url:'tasks?task_id=4',color:'',details:[['Statut','À faire']],editable:false}];
const EVENT={id:5,title:'Réunion',start:'2026-12-08T10:00',end:'2026-12-08T11:00',allDay:false,location:'Salle',notes:'',attendees:[{id:17,name:'Sara Test'}],author:{id:17,name:'Sara Test'},canEdit:true,version:'v1'};

beforeAll(()=>{bundle('calendar-data.js');bundle('calendar-page.js');});
beforeEach(()=>{
  sessionStorage.clear();
  document.body.innerHTML='<main id="agenda"></main><dialog id="modal"><h2 id="modal-title"></h2><div id="modal-body"></div></dialog>';host=document.querySelector('main');
  window.TriplanNextConfig={user:{id:17},baseUrl:'http://localhost/CRM/'};
  window.PrototypeSegments={html:(label,items,value,{name})=>'<div role="group" aria-label="'+label+'" data-name="'+name+'">'+items.map(([key,text])=>'<button type="button" data-value="'+key+'">'+text+'</button>').join('')+'</div>',mount:()=>jest.fn()};
  window.PrototypeSkeleton={show:jest.fn(()=>jest.fn())};
  window.ResizeObserver=class{observe(){}disconnect(){}};
  window.CrmNextHolidays={ready:async()=>[],mount:jest.fn(()=>({sync:jest.fn(),dayCellDidMount(){},dayCellWillUnmount(){}}))};
  window.FullCalendar={Calendar};
  matches=HTMLElement.prototype.matches;
  jest.spyOn(HTMLElement.prototype,'matches').mockImplementation(function(selector){return selector===':popover-open'?Boolean(this.__open):matches.call(this,selector);});
  HTMLElement.prototype.showPopover=function(){this.__open=true;};HTMLElement.prototype.hidePopover=function(){this.__open=false;};
  data={config:jest.fn(async()=>JSON.parse(JSON.stringify(CONFIG))),range:jest.fn(async()=>({items:JSON.parse(JSON.stringify(ITEMS)),failed:[]})),
    event:jest.fn(async()=>JSON.parse(JSON.stringify(EVENT))),save:jest.fn(async event=>({...EVENT,...event})),remove:jest.fn(async id=>({deleted:id}))};
  window.CrmNextCalendarData=data;notify=jest.fn();
  modal=jest.fn((title,content)=>{document.querySelector('#modal-title').textContent=title;document.querySelector('#modal-body').replaceChildren(content);document.querySelector('#modal').showModal();});
});
afterEach(()=>{controller?.destroy();controller=null;jest.restoreAllMocks();delete HTMLElement.prototype.showPopover;delete HTMLElement.prototype.hidePopover;delete window.CrmConfirm;});
async function mount(saved){
  if(saved)sessionStorage.setItem('crm-next-agenda:17',JSON.stringify(saved));
  window.CrmNextCalendarData=data;controller=window.CrmNextCalendar.mount(host,{notify,modal,script:jest.fn(async()=>{})});await controller.ready;await settle();
}
const segment=(name,value)=>host.dispatchEvent(new CustomEvent('segmentchange',{bubbles:true,detail:{name,value}}));
const entry=item=>({jsEvent:{preventDefault(){}},event:{extendedProps:{item}},el:host});

test('requests use crm_next_calendar: reads are GET, a save or a deletion is a POST write',async()=>{
  const read=jest.fn(async()=>({}));window.CrmNextTransport={read};bundle('calendar-data.js');const api=window.CrmNextCalendarData,signal=new AbortController().signal;
  await api.config(signal);await api.range({start:'2026-12-01',end:'2026-12-31',scope:'mine',sources:['events','tasks']},signal);await api.event(5,signal);
  await api.save({title:'A'},{requestKey:'key-12345678'});await api.save({title:'B'},{id:5,version:'v1'});await api.remove(5,'v2');
  expect(read.mock.calls).toEqual([
    ['crm_next_calendar',{operation:'config'},signal,'GET',{}],
    ['crm_next_calendar',{operation:'range',start:'2026-12-01',end:'2026-12-31',scope:'mine',sources:'events,tasks'},signal,'GET',{}],
    ['crm_next_calendar',{operation:'event',id:5},signal,'GET',{}],
    ['crm_next_calendar',{operation:'save',id:0,version:'',request_key:'key-12345678',payload:'{"title":"A"}'},undefined,'POST',{write:true}],
    ['crm_next_calendar',{operation:'save',id:5,version:'v1',request_key:'',payload:'{"title":"B"}'},undefined,'POST',{write:true}],
    ['crm_next_calendar',{operation:'delete',id:5,version:'v2'},undefined,'POST',{write:true}]]);
  delete window.CrmNextTransport;
});

test('the page reads the shown period from the visible sources, paints each item in its source colour and repaints without a read when a source is hidden',async()=>{
  await mount({view:'month',hidden:['tasks']});
  expect(options.initialView).toBe('dayGridMonth');expect(options.editable).toBe(false);expect(options.initialDate).toBe('2026-12-08');
  expect(data.range).toHaveBeenCalledTimes(1);expect(data.range.mock.calls[0][0]).toEqual({start:'2026-11-30',end:'2027-01-10',scope:'team',sources:['events']});
  expect(calendar.events.map(event=>[event.id,event.backgroundColor,event.textColor])).toEqual([['events:5','#3960b0','#fff']]);
  const tasks=host.querySelector('[data-agenda-source="tasks"]'),events=host.querySelector('[data-agenda-source="events"]');expect(tasks.checked).toBe(false);expect(events.checked).toBe(true);
  tasks.click();await settle();expect(data.range).toHaveBeenCalledTimes(2);expect(data.range.mock.calls[1][0].sources).toEqual(['events','tasks']);
  expect(calendar.events.map(event=>[event.id,event.backgroundColor,event.textColor])).toEqual([['events:5','#3960b0','#fff'],['tasks:4','#f2c94c','#000']]);
  events.click();await settle();expect(data.range).toHaveBeenCalledTimes(2);expect(calendar.events.map(event=>event.id)).toEqual(['tasks:4']);
  expect(JSON.parse(sessionStorage.getItem('crm-next-agenda:17')).hidden).toEqual(['events']);
});

test('failed sources are named, « Les miens » rereads the period and a view change opens on today',async()=>{
  data.range.mockResolvedValueOnce({items:[],failed:['tasks']});await mount({view:'month'});
  const status=host.querySelector('[data-agenda-status]');expect(status.hidden).toBe(false);expect(status.textContent).toBe('Sources indisponibles : Tâches.');
  expect(host.querySelector('.crm-agenda-empty').hidden).toBe(false);
  segment('agenda-scope','mine');await settle();expect(data.range.mock.calls[1][0].scope).toBe('mine');expect(status.hidden).toBe(true);
  segment('agenda-view','week');expect(calendar.changeView).toHaveBeenCalledWith('timeGridWeek','2026-12-08');
  expect(JSON.parse(sessionStorage.getItem('crm-next-agenda:17'))).toMatchObject({view:'week',scope:'mine'});
});

test('a new all-day event is saved with an exclusive end and one request key across a failed attempt',async()=>{
  await mount({view:'month'});host.querySelector('[data-agenda-create]').click();
  expect(modal.mock.calls[0][0]).toBe('Nouvel événement');const form=document.querySelector('#modal form'),dialog=document.querySelector('#modal');
  expect(form.elements.startDate.value).toBe('2026-12-08');expect(form.elements.startTime.value).toBe('09:00');expect(form.elements.endTime.value).toBe('10:00');
  expect(controller.dirty()).toBe(false);form.elements.title.value='Salon';expect(controller.dirty()).toBe(true);
  form.elements.allDay.click();expect(form.elements.startTime.disabled).toBe(true);expect(form.elements.startTime.hidden).toBe(true);
  form.elements.startDate.value='2027-02-03';form.elements.endDate.value='2027-02-04';form.elements.attendees.options[1].selected=true;
  data.save.mockRejectedValueOnce(Error('Participant inconnu.'));
  form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await settle();
  expect(form.querySelector('[role="alert"]').textContent).toBe('Participant inconnu.');expect(dialog.open).toBe(true);
  form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await settle();
  expect(data.save).toHaveBeenCalledTimes(2);const [payload,meta]=data.save.mock.calls[1];
  expect(payload).toEqual({title:'Salon',allDay:true,start:'2027-02-03',end:'2027-02-05',location:'',notes:'',attendees:[18]});
  expect(meta.requestKey).toBeTruthy();expect(data.save.mock.calls[0][1].requestKey).toBe(meta.requestKey);
  expect(dialog.open).toBe(false);expect(notify).toHaveBeenCalledWith('Événement enregistré.');expect(controller.dirty()).toBe(false);
});

test('an own event saves over its version; an uncertain answer closes the dialog and rereads; a deletion asks first',async()=>{
  await mount({view:'month'});options.eventClick(entry(ITEMS[0]));await settle();
  expect(data.event).toHaveBeenCalledWith(5);expect(modal.mock.calls[0][0]).toBe('Modifier l’événement');
  let form=document.querySelector('#modal form');expect(form.elements.startTime.value).toBe('10:00');expect(form.textContent).toContain('Créé par Sara Test');
  form.elements.endTime.value='09:00';form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await settle();
  expect(data.save).not.toHaveBeenCalled();expect(form.querySelector('[role="alert"]').textContent).toBe('La fin doit suivre le début.');
  form.elements.endTime.value='12:00';data.save.mockRejectedValueOnce(Object.assign(Error('Résultat inconnu.'),{uncertain:true}));const reads=data.range.mock.calls.length;
  form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await settle();
  expect(data.save.mock.calls[0]).toEqual([expect.objectContaining({start:'2026-12-08T10:00',end:'2026-12-08T12:00'}),{id:5,version:'v1'}]);
  expect(document.querySelector('#modal').open).toBe(false);expect(notify).toHaveBeenCalledWith('Résultat inconnu.');expect(data.range.mock.calls.length).toBe(reads+1);
  options.eventClick(entry(ITEMS[0]));await settle();form=document.querySelector('#modal form');
  window.CrmConfirm={open:jest.fn(async()=>false)};form.querySelector('[data-agenda-delete]').click();await settle();expect(data.remove).not.toHaveBeenCalled();
  window.CrmConfirm.open.mockResolvedValueOnce(true);form.querySelector('[data-agenda-delete]').click();await settle();
  expect(window.CrmConfirm.open).toHaveBeenLastCalledWith(expect.objectContaining({title:'Supprimer l’événement ?',danger:true}));
  expect(data.remove).toHaveBeenCalledWith(5,'v1');expect(notify).toHaveBeenLastCalledWith('Événement supprimé.');expect(document.querySelector('#modal').open).toBe(false);
});

test('another user’s event opens read-only; another source’s item shows its details and a link to its page',async()=>{
  data.event.mockResolvedValueOnce({...EVENT,canEdit:false,author:{id:18,name:'Omar Test'}});await mount({view:'month'});
  options.eventClick(entry(ITEMS[0]));await settle();const body=document.querySelector('#modal-body');
  expect(document.querySelector('#modal-title').textContent).toBe('Réunion');expect(body.querySelector('input,select,textarea,[data-agenda-delete]')).toBeNull();
  expect(body.textContent).toContain('Omar Test');expect(body.textContent).toContain('Seul l’auteur ou un administrateur modifie cet événement.');
  document.querySelector('#modal').close();
  options.eventClick(entry(ITEMS[1]));await settle();const popover=host.querySelector('#agenda-item');
  expect(popover.__open).toBe(true);expect(data.event).toHaveBeenCalledTimes(1);expect(popover.querySelector('h2').textContent).toBe('Relancer <client>');expect(popover.querySelector('client')).toBeNull();
  expect(popover.textContent).toContain('Tâches');expect(popover.textContent).toContain('À faire');expect(popover.querySelector('a.crm-agenda-open').getAttribute('href')).toBe('http://localhost/CRM/tasks?task_id=4');
  popover.querySelector('[data-agenda-item-close]').click();expect(popover.__open).toBe(false);
});

test('a deleted event reported by its read refreshes the period; the heartbeat waits for 30 s and for an open form',async()=>{
  await mount({view:'month'});data.event.mockRejectedValueOnce(Object.assign(Error('Événement introuvable ou supprimé.'),{status:404}));
  options.eventClick(entry(ITEMS[0]));await settle();expect(notify).toHaveBeenCalledWith('Événement introuvable ou supprimé.');expect(data.range).toHaveBeenCalledTimes(2);
  const now=Date.now();jest.spyOn(Date,'now').mockReturnValue(now+31000);
  host.querySelector('[data-agenda-create]').click();await controller.heartbeat();expect(data.range).toHaveBeenCalledTimes(2);
  document.querySelector('#modal').close();await controller.heartbeat();expect(data.range).toHaveBeenCalledTimes(3);
  await controller.heartbeat();expect(data.range).toHaveBeenCalledTimes(3);
});
