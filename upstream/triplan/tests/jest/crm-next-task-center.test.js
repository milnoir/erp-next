const fs=require('fs'),path=require('path');
const read=name=>fs.readFileSync(path.join(__dirname,'../../assets/crm-next',name),'utf8');
const settle=async()=>{for(let i=0;i<8;i++)await Promise.resolve();};
const task=(id,status,extra={})=>({id,category:'whatsapp',status,title:'Envoi de message',created_at:1764600000,updated_at:1764600300,total:2,completed:1,lead_ids:[5201,5202],failed_ids:[],errors:{},previous_errors:{},parameters:{},provider_status:'',next_run:0,attempts:0,delivery_attempts:0,can_retry:false,retry_version:0,retry_reason:'',...extra});
let requests,responses,confirm,intervals;

function respond(data,status=200){return {ok:status<400,status,json:async()=>({success:status<400,data})};}
function mount(taskCenter=true){
  window.eval(read('task-center.js'));
  window.TriplanNextTaskCenter.mount({ajaxUrl:'/wp-admin/admin-ajax.php',nonce:'n0nce',taskCenter,confirm});
}
const panel=id=>document.getElementById(id);
const sent=action=>requests.filter(body=>body.get('action')===action);

beforeEach(()=>{
  document.body.innerHTML='<header class="crm-header"><div class="header-actions"><button class="icon-button header-task" data-preview-page="Mes tâches" aria-label="Mes tâches"><i class="fa-solid fa-list-check"></i><span class="notification-dot"></span></button><button class="button primary global-create">Créer</button><button class="header-profile">TA</button></div></header>';
  requests=[];confirm=jest.fn(async()=>true);
  responses={
    get_crm_user_tasks:body=>body.get('tab')==='history'
      ?{tasks:[task(3,'completed',{category:'email'}),task(2,'failed',{failed_ids:[5202],errors:{5202:'Numéro invalide'},can_retry:true,retry_version:0})],counts:{current:1,history:2},updates:[],next_cursor:null}
      :{tasks:[task(1,'running',{category:'sheets',title:'Actualisation des lignes'})],counts:{current:1,history:2},updates:[],next_cursor:null},
    retry_crm_user_task:()=>({task:task(2,'retrying')}),
    triplan_assignment_inbox:body=>({rows:body.get('operation')==='read'?[{id:2,message:'Deuxième',created_at:1764600000,url:'/CRM/tasks?task_id=2'}]:[{id:1,message:'Première',created_at:1764600000,url:'/CRM/tasks?task_id=1'},{id:2,message:'Deuxième',created_at:1764600000,url:'/CRM/tasks?task_id=2'}],has_more:body.get('operation')!=='read',before:1}),
  };
  window.fetch=jest.fn(async(_url,{body})=>{requests.push(body);return respond(responses[body.get('action')](body));});
  window.TriplanNextConfig={ajaxUrl:'/wp-admin/admin-ajax.php'};window.eval(read('transport.js')); // after the stub (#1187)
  const matches=HTMLElement.prototype.matches;
  jest.spyOn(HTMLElement.prototype,'matches').mockImplementation(function(selector){return selector===':popover-open'?Boolean(this.__open):matches.call(this,selector);});
  HTMLElement.prototype.showPopover=function(){this.__open=true;const event=new Event('toggle');event.newState='open';this.dispatchEvent(event);};
  HTMLElement.prototype.hidePopover=function(){this.__open=false;const event=new Event('toggle');event.newState='closed';this.dispatchEvent(event);};
  window.PrototypeSegments={html:(label,items,value,{attribute})=>'<div class="crm-segments" role="group" aria-label="'+label+'">'+items.map(([key,text])=>'<button type="button" '+attribute+'="'+key+'" aria-pressed="'+(key===value)+'">'+text+'</button>').join('')+'</div>',mount:()=>()=>{}};
  window.PrototypeControls={enhance:jest.fn(),release:jest.fn()};
  intervals=[];jest.spyOn(window,'setInterval').mockImplementation((callback,delay)=>{intervals.push([callback,delay]);return intervals.length;});
});
afterEach(()=>{jest.restoreAllMocks();delete HTMLElement.prototype.showPopover;delete HTMLElement.prototype.hidePopover;document.querySelectorAll('.next-header-panel').forEach(node=>node.remove());});

test('task-center roles get « Mes tâches » and the bell, with counts on their badges',async()=>{
  mount();await settle();
  const tasks=document.querySelector('.header-task'),bell=document.querySelector('.header-bell');
  expect([...document.querySelector('.header-actions').children].map(node=>node.className.split(' ').pop())).toEqual(['header-task','header-bell','global-create','header-profile']);
  expect(tasks.hasAttribute('data-preview-page')).toBe(false);expect(tasks.querySelector('.notification-dot')).toBeNull();
  expect(tasks.getAttribute('aria-label')).toBe('Mes tâches : 1 en cours');expect(tasks.querySelector('.next-header-badge').textContent).toBe('1');
  expect(bell.getAttribute('aria-label')).toBe('Notifications des tâches : 2+ non lue(s)');expect(bell.querySelector('.next-header-badge').textContent).toBe('2+');
  expect(bell.querySelector('i').className).toBe('fa-solid fa-bell');
  expect(Object.fromEntries(sent('get_crm_user_tasks')[0])).toMatchObject({nonce:'n0nce',tab:'current',category:'',visible_ids:'[]'});
  expect(tasks.getAttribute('aria-controls')).toBe('next-task-center');expect(tasks.getAttribute('aria-haspopup')).toBe('dialog');
});

test('other roles keep the bell only',async()=>{
  mount(false);await settle();
  expect(document.querySelector('.header-task')).toBeNull();
  expect(document.querySelector('.header-bell')).not.toBeNull();
  expect(sent('get_crm_user_tasks')).toHaveLength(0);
});

test('the panel lists current and past tasks with status, progress, details and the type filter',async()=>{
  mount();await settle();
  document.querySelector('.header-task').click();await settle();
  const root=panel('next-task-center');
  expect(root.__open).toBe(true);expect(document.querySelector('.header-task').getAttribute('aria-expanded')).toBe('true');
  expect(document.activeElement).toBe(root.querySelector('[data-task-tab="current"]'));
  expect([...root.querySelectorAll('[data-task-tab]')].map(button=>button.textContent)).toEqual(['En cours · 1','Historique · 2']);
  const running=root.querySelector('[data-task-id="1"]');
  expect(running.querySelector('.status-cell').className).toBe('status-cell pending');
  expect(running.querySelector('progress').getAttribute('aria-label')).toBe('Google Sheets : 1 sur 2 traité(s)');
  root.querySelector('[data-task-tab="history"]').click();await settle();
  expect(sent('get_crm_user_tasks').at(-1).get('tab')).toBe('history');
  expect([...root.querySelectorAll('[data-task-id]')].map(card=>card.dataset.taskId)).toEqual(['3','2']);
  const failed=root.querySelector('[data-task-id="2"]');
  expect(failed.querySelector('.status-cell').className).toBe('status-cell canceled');
  expect(failed.querySelector('.next-task-error').textContent).toBe('Numéro invalide');
  expect(failed.querySelector('dd:last-of-type').textContent).toBe('Numéro invalide');
  expect(root.querySelector('[data-task-tab="history"]').getAttribute('aria-pressed')).toBe('true');
  const select=root.querySelector('[data-task-category]');expect(window.PrototypeControls.enhance).toHaveBeenCalledWith(root);
  select.value='email';select.dispatchEvent(new Event('change'));await settle();
  expect(sent('get_crm_user_tasks').at(-1).get('category')).toBe('email');
  root.querySelector('[data-task-close]').click();
  expect(root.__open).toBe(false);expect(document.activeElement).toBe(document.querySelector('.header-task'));
});

test('retrying asks first, keeps the panel open after the modal confirmation and sends the versioned retry',async()=>{
  mount();await settle();
  document.querySelector('.header-task').click();await settle();
  const root=panel('next-task-center');root.querySelector('[data-task-tab="history"]').click();await settle();
  // A modal confirmation dismisses auto popovers, as browsers do.
  confirm.mockImplementation(async()=>{root.hidePopover();return true;});
  root.querySelector('[data-task-retry="2"]').click();await settle();
  expect(confirm).toHaveBeenCalledWith(expect.objectContaining({title:'Relancer « Envoi de message » ?',confirmLabel:'Relancer',message:expect.stringContaining('Seuls #5202 seront relancés')}));
  expect(confirm.mock.calls[0][0].message).toContain('vérifiez d’abord la réception');
  expect(root.__open).toBe(true);
  expect(Object.fromEntries(sent('retry_crm_user_task')[0])).toMatchObject({task_id:'2',version:'0',nonce:'n0nce'});
  await settle();
  expect(root.querySelector('[data-task-feedback]').textContent).toBe('Relance enregistrée en arrière-plan.');
  confirm.mockResolvedValueOnce(false);
  const before=sent('retry_crm_user_task').length;root.querySelector('[data-task-retry="2"]').click();await settle();
  expect(sent('retry_crm_user_task')).toHaveLength(before);
});

test('a relaunch left without an answer is uncertain; a refusal shows the server message (#1187)',async()=>{
  mount();await settle();
  document.querySelector('.header-task').click();await settle();
  const root=panel('next-task-center'),feedback=()=>root.querySelector('[data-task-feedback]').textContent;
  root.querySelector('[data-task-tab="history"]').click();await settle();
  window.fetch.mockImplementationOnce(async()=>{throw new TypeError('Failed to fetch');});
  root.querySelector('[data-task-retry="2"]').click();await settle();
  expect(feedback()).toBe('Réponse incertaine : actualisez le suivi avant de réessayer.');
  window.fetch.mockImplementationOnce(async()=>respond({message:'Relance déjà en cours.'},409));
  root.querySelector('[data-task-retry="2"]').click();await settle();
  expect(feedback()).toBe('Relance déjà en cours.');
});
test('the bell lists unread notifications, marks one read and keeps focus in the list',async()=>{
  mount();await settle();
  const bell=document.querySelector('.header-bell');bell.click();await settle();
  const root=panel('next-task-inbox');
  expect(root.__open).toBe(true);expect(document.activeElement).toBe(root.querySelector('[data-inbox-close]'));
  expect([...root.querySelectorAll('[data-inbox-row] a')].map(link=>link.textContent)).toEqual(['Première','Deuxième']);
  expect(root.querySelector('[data-inbox-row="1"] a').getAttribute('href')).toBe('/CRM/tasks?task_id=1');
  expect(root.querySelector('[data-inbox-more]').hidden).toBe(false);
  root.querySelector('[data-inbox-read="1"]').click();await settle();
  expect(Object.fromEntries(sent('triplan_assignment_inbox').at(-1))).toMatchObject({operation:'read',id:'1'});
  expect([...root.querySelectorAll('[data-inbox-row]')].map(row=>row.dataset.inboxRow)).toEqual(['2']);
  expect(document.activeElement).toBe(root.querySelector('[data-inbox-row="2"] a'));
  expect(bell.querySelector('.next-header-badge').textContent).toBe('1');
  // While closed, the bell refreshes every minute like production.
  expect(intervals.some(([,delay])=>delay===60000)).toBe(true);
});

test('counts refresh every 30 s while closed and every 5 s while open',async()=>{
  jest.useFakeTimers();
  try{
    mount();await settle();
    const calls=()=>sent('get_crm_user_tasks').length,first=calls();
    jest.advanceTimersByTime(29000);await settle();expect(calls()).toBe(first);
    jest.advanceTimersByTime(1000);await settle();expect(calls()).toBe(first+1);
    document.querySelector('.header-task').click();await settle();
    const opened=calls();jest.advanceTimersByTime(5000);await settle();expect(calls()).toBe(opened+1);
  }finally{jest.useRealTimers();}
});
