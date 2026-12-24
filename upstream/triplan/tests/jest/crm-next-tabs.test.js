const fs=require('fs'),path=require('path');
const source=fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next/tabs.js'),'utf8');
let host,width,observer,disconnect,mobile,motion,selected,onSelect;
const tab=(id,label='Lead '+id,trash=false)=>`<div class="record-tab${trash?' is-trash':''}" data-tab-id="${id}"><button data-open-key="${id}"><i class="fa-solid fa-${String(id).includes(':')?'address-card':'plane'}" aria-hidden="true"></i>${label}</button><button data-close="${id}" aria-label="Fermer">×</button></div>`;
const caption=key=>String(key).includes(':')?'Contact':'Lead';
const sync=(options={})=>window.CrmNextTabs.sync({selected,onSelect,caption,...options});
const advance=()=>jest.advanceTimersByTime(220);
function pointer(target,type,x,y=10){const event=new Event(type,{bubbles:true,cancelable:true});Object.assign(event,{pointerId:1,clientX:x,clientY:y,button:0});target.dispatchEvent(event);}
beforeEach(()=>{
  jest.useFakeTimers();width=300;selected=1;motion=true;
  document.body.innerHTML='<div class="workspace-bar"><div id="record-tabs">'+[tab(1),tab(2),tab('contact:9','Contact réel',true),tab(4),tab(5)].join('')+'</div><div class="record-navigation"><span id="position"></span><button data-action="previous">Previous</button><button data-action="next">Next</button></div></div>';
  host=document.querySelector('#record-tabs');host.setPointerCapture=jest.fn();host.hasPointerCapture=()=>false;
  Object.defineProperties(host,{clientWidth:{get:()=>width},scrollWidth:{get:()=>host.children.length*100}});
  jest.spyOn(HTMLElement.prototype,'offsetLeft','get').mockImplementation(function(){return this.classList.contains('record-tab')?[...host.children].indexOf(this)*100:0;});
  jest.spyOn(HTMLElement.prototype,'offsetWidth','get').mockImplementation(function(){return this.classList.contains('record-tab')?100:0;});
  jest.spyOn(HTMLElement.prototype,'getBoundingClientRect').mockImplementation(function(){const left=this.classList.contains('record-tab')?this.offsetLeft-host.scrollLeft:0;return {left,right:left+(this===host?width:100),top:0,bottom:30,width:this===host?width:100,height:30};});
  const matches=HTMLElement.prototype.matches;
  jest.spyOn(HTMLElement.prototype,'matches').mockImplementation(function(selector){return selector===':popover-open'?Boolean(this.__open):matches.call(this,selector);});
  HTMLElement.prototype.showPopover=function(){this.__open=true;this.dispatchEvent(new Event('toggle'));};
  HTMLElement.prototype.hidePopover=function(){this.__open=false;this.dispatchEvent(new Event('toggle'));};
  mobile={matches:false,addEventListener:jest.fn(),removeEventListener:jest.fn()};window.matchMedia=jest.fn(()=>mobile);
  disconnect=jest.fn();window.ResizeObserver=jest.fn(callback=>{observer=callback;return {observe:jest.fn(),disconnect};});
  window.CrmNextMotion={enabled:()=>motion,animate:jest.fn(()=>({cancel:jest.fn()}))};
  onSelect=jest.fn(value=>{selected=value;sync();});window.eval(source);
});
afterEach(()=>{window.CrmNextTabs.destroy();jest.restoreAllMocks();jest.useRealTimers();delete HTMLElement.prototype.showPopover;delete HTMLElement.prototype.hidePopover;});

test('overflow appears before navigation, lists all typed records and preserves trash/current semantics',()=>{
  selected='contact:9';sync();advance();const trigger=document.querySelector('.next-tabs-overflow');
  expect(trigger.hidden).toBe(false);expect(trigger.nextElementSibling.dataset.action).toBe('previous');trigger.click();
  const menu=document.querySelector('.next-tabs-menu');expect(menu.querySelectorAll('[role="menuitemradio"]')).toHaveLength(5);
  const current=menu.querySelector('[aria-checked="true"]');expect(current.classList.contains('is-trash')).toBe(true);expect(current.textContent).toContain('Contact réel');expect(current.textContent).toContain('Contact · 9 · Corbeille');expect(document.activeElement).toBe(current);
  sync();expect(menu.__open).toBe(true);expect(document.activeElement).toBe(current);
  menu.querySelector('[data-tab-choice="2"]').click();expect(onSelect).toHaveBeenCalledWith(2);expect(trigger.getAttribute('aria-expanded')).toBe('false');
  trigger.click();menu.querySelector('[data-tab-choice="contact:9"]').click();expect(onSelect).toHaveBeenLastCalledWith('contact:9');
});

test('overflow keyboard navigation wraps, Escape restores focus, and responsive changes hide it',()=>{
  sync();document.querySelector('.next-tabs-overflow').click();const menu=document.querySelector('.next-tabs-menu'),trigger=document.querySelector('.next-tabs-overflow');
  menu.dispatchEvent(new KeyboardEvent('keydown',{key:'End',bubbles:true}));expect(document.activeElement.dataset.tabChoice).toBe('5');
  menu.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true}));expect(document.activeElement.dataset.tabChoice).toBe('1');
  menu.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));expect(document.activeElement).toBe(trigger);expect(menu.__open).toBe(false);
  width=600;observer();advance();expect(trigger.hidden).toBe(true);
  width=200;mobile.matches=true;sync();expect(trigger.hidden).toBe(true);
});

test('centering clamps at strip edges and rapid selection cancels the older scroll',()=>{
  sync();selected=5;sync();jest.advanceTimersByTime(48);expect(host.scrollLeft).toBeGreaterThan(0);
  selected=2;sync();advance();expect(host.scrollLeft).toBe(0);
  selected='contact:9';sync();advance();expect(host.scrollLeft).toBe(100);
  selected=5;sync();advance();expect(host.scrollLeft).toBe(200);
  host.scrollLeft=80;sync();advance();expect(host.scrollLeft).toBe(80); // Routine rerenders do not undo manual strip scrolling.
});

test('frequent chrome rebuilds retain one overflow trigger and settle only the current selection',()=>{
  sync();const trigger=document.querySelector('.next-tabs-overflow');
  for(const id of [5,2,4,1,3]){
    observer();window.CrmNextTabs.cancel();host.innerHTML=[1,2,3,4,5].map(value=>tab(value)).join('');selected=id;sync();jest.advanceTimersByTime(16);
  }
  advance();expect(host.scrollLeft).toBe(100);expect(document.querySelectorAll('.next-tabs-overflow')).toHaveLength(1);expect(document.querySelector('.next-tabs-overflow')).toBe(trigger);
  expect(document.querySelectorAll('[data-action="previous"]')).toHaveLength(1);expect(document.querySelectorAll('[data-action="next"]')).toHaveLength(1);
});

test('only an explicitly new tab pops once and keyboard/reduced motion settles immediately',()=>{
  sync();host.insertAdjacentHTML('beforeend',tab(6));selected=6;sync({newKey:6});
  expect(window.CrmNextMotion.animate).toHaveBeenCalledTimes(1);expect(window.CrmNextMotion.animate).toHaveBeenCalledWith(host.lastChild,expect.any(Array),{duration:180});
  const animation=window.CrmNextMotion.animate.mock.results[0].value;window.CrmNextTabs.cancel();expect(animation.cancel).toHaveBeenCalled();
  sync({newKey:6});expect(window.CrmNextMotion.animate).toHaveBeenCalledTimes(1);
  motion=false;host.insertAdjacentHTML('beforeend',tab(7));selected=7;sync({newKey:7});expect(host.scrollLeft).toBe(400);expect(window.CrmNextMotion.animate).toHaveBeenCalledTimes(1);
});

test('pointer drag still carries in two dimensions, commits order, suppresses its click and can cancel',()=>{
  motion=false;sync();const reordered=jest.fn(),clicked=jest.fn();document.addEventListener('prototype:tabs-reorder',reordered);host.addEventListener('click',clicked);
  const first=host.firstChild,opener=first.querySelector('[data-open-key]');pointer(opener,'pointerdown',40);pointer(document,'pointermove',240,65);
  expect(document.querySelector('.tab-carry').style.transform).toContain('200px, 55px');pointer(document,'pointerup',240,65);
  expect([...host.children].map(element=>element.dataset.tabId)).toEqual(['2','1','contact:9','4','5']);expect(reordered.mock.calls[0][0].detail).toEqual([2,1,'contact:9',4,5]);
  opener.click();expect(clicked).not.toHaveBeenCalled();expect(document.querySelector('.tab-carry')).toBeNull();
  const order=[...host.children];pointer(opener,'pointerdown',140);pointer(document,'pointermove',10);host.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));expect([...host.children]).toEqual(order);
  document.removeEventListener('prototype:tabs-reorder',reordered);
});

test('Alt+arrows reorder without motion, preserve focus and cleanup disconnects observers',()=>{
  motion=false;sync();const reordered=jest.fn();document.addEventListener('prototype:tabs-reorder',reordered);
  const opener=host.firstChild.querySelector('[data-open-key]');opener.focus();opener.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',altKey:true,bubbles:true}));
  expect(reordered.mock.calls[0][0].detail).toEqual([2,1,'contact:9',4,5]);expect(document.activeElement).toBe(opener);expect(window.CrmNextMotion.animate).not.toHaveBeenCalled();
  window.CrmNextTabs.destroy();expect(disconnect).toHaveBeenCalled();expect(document.querySelector('.next-tabs-overflow')).toBeNull();document.removeEventListener('prototype:tabs-reorder',reordered);
});
