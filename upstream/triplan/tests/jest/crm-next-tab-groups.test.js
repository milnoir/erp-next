/**
 * Groups of open tabs (#1677): the row (tabs.js), the groups and their menus (tab-groups.js) and what the account
 * keeps. The row is a small stand-in for workspace-host.js; the real one runs in crm-next-generic-app.test.js.
 */
const fs=require('fs'),path=require('path');
const read=name=>fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next',name),'utf8');
let host,opened,selected,groups,stored,row,moved;
const labels=key=>({1:'Un',2:'Deux',3:'Trois',4:'Quatre','item:9':'Neuf'}[key]||'Note '+key);
const tab=key=>host.querySelector('[data-tab-id="'+key+'"]')||Object.assign(document.createElement('div'),{className:'record-tab',innerHTML:'<button data-open-key="'+key+'"><i class="fa-solid fa-note" aria-hidden="true"></i> '+labels(key)+'</button><button data-close="'+key+'">×</button>'});
function draw(){
  opened=groups.arrange(opened);
  const nodes=opened.map(key=>{const node=tab(key);node.dataset.tabId=String(key);node.classList.toggle('current',key===selected);return node;});
  groups.render(opened,nodes,selected);window.CrmNextTabs.sync({selected,onSelect:key=>{selected=key;groups.reveal(key);draw();},caption:()=>'Note'});groups.save(labels);
}
const shape=()=>[...host.children].map(node=>node.matches('.tab-group')?{[node.querySelector('.tab-group-name').textContent]:[...node.querySelectorAll('.record-tab')].map(item=>item.dataset.tabId)}:node.dataset.tabId);
const group=()=>host.querySelector('.tab-group');
const panel=()=>document.querySelector('#tab-group-menu');
const choose=label=>[...document.querySelectorAll('#record-actions [role="menuitem"]')].find(button=>button.textContent.trim()===label).click();
const menu=key=>tab(key).firstElementChild.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true}));
function pointer(target,type,x){const event=new Event(type,{bubbles:true,cancelable:true});Object.assign(event,{pointerId:1,clientX:x,clientY:10,button:0});target.dispatchEvent(event);}
function drag(key,...stops){pointer(tab(key).firstElementChild,'pointerdown',left(tab(key))+10);stops.forEach(x=>pointer(document,'pointermove',x));}
// The click that ends a drag is ignored: the row answers clicks again on the next tick.
const drop=()=>{pointer(document,'pointerup',0);return new Promise(resolve=>setTimeout(resolve,0));};
// 100 px per tab, 60 per group name, 30 for its three dots; everything folded takes only the name.
function width(node){
  if(node.matches('.tab-group'))return [...node.children].reduce((sum,child)=>sum+width(child),0);
  return node.hidden?0:node.matches('.record-tab')?100:node.matches('.tab-group-label')?60:node.matches('.tab-group-more')?30:0;
}
function left(node){let x=0;for(let item=node;item&&item!==host;item=item.parentElement)for(let before=item.previousElementSibling;before;before=before.previousElementSibling)x+=width(before);return x;}

beforeEach(()=>{
  document.body.innerHTML='<div class="workspace-bar"><div id="record-tabs"></div><div class="record-navigation"><button data-action="previous"></button></div></div>';
  host=document.querySelector('#record-tabs');host.setPointerCapture=()=>{};host.hasPointerCapture=()=>false;
  Object.defineProperties(host,{clientWidth:{configurable:true,get:()=>2000},scrollWidth:{configurable:true,get:()=>1000}});
  jest.spyOn(HTMLElement.prototype,'getBoundingClientRect').mockImplementation(function(){const x=host.contains(this)?left(this):0,w=host.contains(this)?width(this):0;return {left:x,right:x+w,top:0,bottom:30,width:w,height:30};});
  const matches=HTMLElement.prototype.matches;
  jest.spyOn(HTMLElement.prototype,'matches').mockImplementation(function(selector){return selector===':popover-open'?Boolean(this.__open):matches.call(this,selector);});
  HTMLElement.prototype.showPopover=function(){this.__open=true;};
  HTMLElement.prototype.hidePopover=function(){const event=new Event('beforetoggle');event.newState='closed';this.dispatchEvent(event);this.__open=false;};
  window.matchMedia=()=>({matches:false,addEventListener(){},removeEventListener(){}});window.ResizeObserver=class{observe(){}disconnect(){}};
  window.CrmNextMotion={enabled:()=>false,animate:jest.fn()};
  stored={};window.CrmNextWorkspacePreferences={groups:()=>stored,setGroup:jest.fn((id,value)=>{if(value)stored[id]=value;else delete stored[id];})};
  for(const name of ['records.js','tabs.js','tab-groups.js'])window.eval(read(name));
  groups=window.CrmNextTabGroups;opened=[1,2,3,4];selected=1;
  row={keys:()=>opened,set:jest.fn(keys=>{opened=keys;draw();}),close:jest.fn(keys=>{opened=opened.filter(key=>!keys.includes(key));draw();})};
  groups.connect(row);moved=event=>{opened=event.detail;draw();};document.addEventListener('prototype:tabs-reorder',moved);draw();
});
afterEach(()=>{
  window.CrmNextTabs.destroy();document.removeEventListener('prototype:tabs-reorder',moved);jest.restoreAllMocks();
  delete HTMLElement.prototype.showPopover;delete HTMLElement.prototype.hidePopover;delete window.CrmNextTabGroups;delete window.CrmNextWorkspacePreferences;document.body.replaceChildren();
});

test('a tab dropped on the middle of another one makes a group and asks for its name',async()=>{
  drag(3,150);expect(tab(2).classList.contains('tab-drop-target')).toBe(true);expect(shape()).toEqual(['1','2','3','4']);
  await drop();expect(shape()).toEqual(['1',{'Nouveau groupe':['2','3']},'4']);expect(host.querySelector('.tab-drop-target')).toBeNull();
  expect(document.activeElement).toBe(panel().querySelector('input'));
  const input=panel().querySelector('input');input.value='  Famille Alami ';input.dispatchEvent(new Event('input',{bubbles:true}));
  expect(shape()[1]).toEqual({'Famille Alami':['2','3']});
  input.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));expect(panel().__open).toBe(false);expect(document.activeElement).toBe(group().firstElementChild);
});

test('near its edges a tab still changes place, and a cancelled drag puts everything back',async()=>{
  drag(1,190);expect(shape()).toEqual(['2','1','3','4']);await drop();expect(opened).toEqual([2,1,3,4]);expect(group()).toBeNull();
  groups.join(1,2);draw();const before=shape();
  drag(4,120);expect(shape()).not.toEqual(before);host.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));expect(shape()).toEqual(before);
  // Out of an open group, then cancelled: back inside it, before the three dots.
  drag(1,480);expect(shape()[0]['Nouveau groupe']).toEqual(['2']);window.CrmNextTabs.cancel();expect(shape()).toEqual(before);expect(group().lastElementChild.hasAttribute('data-group-menu')).toBe(true);
});

test('a tab enters an open group where it is dropped, joins a folded one at its end, and leaves on the empty row',async()=>{
  groups.join(2,1);draw();                                    // [1 2] 3 4: name 0-60, 60-160, 160-260, dots, 290-390…
  drag(4,100);await drop();expect(shape()).toEqual([{'Nouveau groupe':['4','1','2']},'3']);
  host.querySelector('[data-group-toggle]').click();expect(group().hasAttribute('data-folded')).toBe(true);
  drag(3,30);expect(group().classList.contains('tab-drop-target')).toBe(true);await drop();
  expect(shape()).toEqual([{'Nouveau groupe':['4','1','2','3']}]);expect(group().hasAttribute('data-folded')).toBe(true);
  host.querySelector('[data-group-toggle]').click();drag(1,900);await drop();expect(shape()).toEqual([{'Nouveau groupe':['4','2','3']},'1']);
});

test('folding keeps the record on screen, marks its group and offers the list of open records',()=>{
  groups.join(2,1);draw();const overflow=document.querySelector('.next-tabs-overflow');expect(overflow.hidden).toBe(true);
  const toggle=host.querySelector('[data-group-toggle]');expect(toggle.getAttribute('aria-label')).toBe('Nouveau groupe · 2 fiches');toggle.click();
  expect(selected).toBe(1);expect(toggle.getAttribute('aria-expanded')).toBe('false');expect(group().classList.contains('has-current')).toBe(true);
  expect(tab(1).hidden&&tab(2).hidden).toBe(true);expect(group().querySelector('.tab-group-count').textContent).toBe('2');expect(group().lastElementChild.hidden).toBe(true);
  expect(overflow.hidden).toBe(false);overflow.click();
  const list=document.querySelector('.next-tabs-menu');expect([...list.children].map(node=>node.getAttribute('role'))).toEqual(['group','menuitemradio','menuitemradio']);
  expect(list.firstElementChild.getAttribute('aria-label')).toBe('Nouveau groupe');expect(list.querySelectorAll('.next-tabs-group [data-tab-choice]')).toHaveLength(2);
  expect(list.querySelector('[data-tab-choice="2"] small').textContent).toBe('Note · 2');
  list.querySelector('[data-tab-choice="2"]').click();expect(selected).toBe(2);expect(group().hasAttribute('data-folded')).toBe(false);
});

test('the group menu renames, colours, ungroups and closes',()=>{
  groups.join(2,1);draw();host.querySelector('[data-group-menu]').click();
  expect(group().classList.contains('tab-tone-violet')).toBe(true);
  panel().querySelector('[data-group-color="green"]').click();expect(group().classList.contains('tab-tone-green')).toBe(true);expect(panel().querySelector('[aria-pressed="true"]').dataset.groupColor).toBe('green');
  const input=panel().querySelector('input');input.value='<b>x</b>';input.dispatchEvent(new Event('input',{bubbles:true}));expect(group().querySelector('b')).toBeNull();
  input.value=' ';input.dispatchEvent(new Event('input',{bubbles:true}));expect(shape()[0]).toHaveProperty(['Nouveau groupe']);
  panel().querySelector('[data-group-choice="ungroup"]').click();expect(shape()).toEqual(['1','2','3','4']);expect(row.close).not.toHaveBeenCalled();expect(stored).toEqual({});
  groups.join(4,3);draw();host.querySelector('[data-group-menu]').click();expect(panel().textContent).toContain('2 fiches');
  panel().querySelector('[data-group-choice="close"]').click();expect(row.close).toHaveBeenCalledWith([3,4]);expect(shape()).toEqual(['1','2']);
});

test('a refused close leaves the group as it is',()=>{
  groups.join(2,1);draw();row.close.mockImplementation(()=>{});host.querySelector('[data-group-menu]').click();
  panel().querySelector('[data-group-choice="close"]').click();expect(shape()).toEqual([{'Nouveau groupe':['1','2']},'3','4']);
});

test('the tab menu groups, adds, removes and closes, by right click or keyboard',()=>{
  menu(1);choose('Nouveau groupe');expect(shape()).toEqual([{'Nouveau groupe':['1']},'2','3','4']);expect(panel().__open).toBe(true);
  tab(3).firstElementChild.dispatchEvent(new KeyboardEvent('keydown',{key:'F10',shiftKey:true,bubbles:true,cancelable:true}));
  choose('Ajouter à « Nouveau groupe »');expect(shape()).toEqual([{'Nouveau groupe':['1','3']},'2','4']);expect(document.activeElement).toBe(tab(3).firstElementChild);
  menu(1);choose('Retirer du groupe');expect(shape()).toEqual([{'Nouveau groupe':['3']},'2','4','1']);
  menu(3);choose('Fermer');expect(row.close).toHaveBeenLastCalledWith([3]);expect(group()).toBeNull();
  // Shift + right click keeps the browser's own menu.
  const native=new MouseEvent('contextmenu',{bubbles:true,cancelable:true,shiftKey:true});tab(2).dispatchEvent(native);expect(native.defaultPrevented).toBe(false);
});

test('Alt + arrows move a tab among its own group, and over a whole group from outside',()=>{
  groups.join(3,2);draw();expect(shape()).toEqual(['1',{'Nouveau groupe':['2','3']},'4']);
  const press=(key,arrow)=>tab(key).firstElementChild.dispatchEvent(new KeyboardEvent('keydown',{key:arrow,altKey:true,bubbles:true}));
  press(1,'ArrowRight');expect(shape()).toEqual([{'Nouveau groupe':['2','3']},'1','4']);
  press(2,'ArrowRight');expect(shape()[0]).toEqual({'Nouveau groupe':['3','2']});press(2,'ArrowRight');expect(shape()[0]).toEqual({'Nouveau groupe':['3','2']});
});

test('only a record opened from a grouped one joins its group; another stays after it',()=>{
  groups.join(2,1);draw();opened.splice(1,0,'item:9');groups.link('item:9',1);draw();expect(shape()).toEqual([{'Nouveau groupe':['1','item:9','2']},'3','4']);
  opened.splice(1,0,7);draw();expect(shape()).toEqual([{'Nouveau groupe':['1','item:9','2']},'7','3','4']);
  groups.link(8,3);expect(groups.of(8)).toBeUndefined();
});

test('the account gets one change per group: names stay out of the comparison and folding is not saved',()=>{
  const {setGroup}=window.CrmNextWorkspacePreferences;groups.join(2,1);draw();const id=group().dataset.tabGroup;
  expect(setGroup.mock.calls).toEqual([[id,{name:'Nouveau groupe',color:'violet',order:0,tabs:[{key:'1',name:'Un'},{key:'2',name:'Deux'}]}]]);
  setGroup.mockClear();draw();host.querySelector('[data-group-toggle]').click();selected=3;draw();expect(setGroup).not.toHaveBeenCalled();
  // A record still being created has no number to come back to.
  opened.push('item:new');groups.link('item:new',1);draw();expect(setGroup).not.toHaveBeenCalled();
  opened.splice(opened.indexOf('item:new'),1,'item:12');groups.rekey('item:new','item:12');draw();expect(setGroup.mock.calls[0][1].tabs.map(row=>row.key)).toEqual(['1','2','item:12']);
  opened=[3];draw();expect(setGroup).toHaveBeenLastCalledWith(id,null);
});

test('saved groups come back folded, in order, without a write; records of an absent module stay saved',()=>{
  const {setGroup}=window.CrmNextWorkspacePreferences;opened=[];
  stored={gbbbb:{name:'Désert',color:'amber',order:1,tabs:[{key:'2',name:'Deux'}]},gaaaa:{name:'Alami',color:'violet',order:0,tabs:[{key:'1',name:'Un'},{key:'other:5',name:''}]},gcccc:{name:'Ailleurs',color:'blue',order:2,tabs:[{key:'other:6',name:''}]}};
  opened=groups.restore(key=>!key.startsWith('other:')).map(row=>Number(row.key));selected=null;draw();
  expect(shape()).toEqual([{Alami:['1']},{'Désert':['2']}]);expect([...host.querySelectorAll('.tab-group')].every(node=>node.hasAttribute('data-folded'))).toBe(true);expect(setGroup).not.toHaveBeenCalled();
  opened.push(3);groups.join(3,1);draw();expect(setGroup.mock.calls).toEqual([['gaaaa',{name:'Alami',color:'violet',order:0,tabs:[{key:'1',name:'Un'},{key:'3',name:'Trois'},{key:'other:5',name:''}]}]]);
  opened=[];draw();expect(Object.keys(stored)).toEqual(['gcccc']);
});

test('companions leave alone the group a person chose; an automatic group is saved once changed by hand (#1687)',async()=>{
  const {setGroup}=window.CrmNextWorkspacePreferences;
  // Put by hand with another record while it loaded: it stays there.
  const mine=groups.join(1,2);draw();expect(groups.gather(1,[1,3],'Un et 1 autre')).toEqual([]);expect(shape()).toEqual([{'Nouveau groupe':['1','2']},'3','4']);
  // Opened from a record of that group: it stays too. One of its companions is in it: it joins.
  expect(groups.link(3,1)).toBe(mine);expect(groups.gather(3,[3,4],'Trois et 1 autre',mine)).toEqual([]);expect(groups.of(4)).toBeUndefined();
  expect(groups.gather(4,[1,4],'Un et 1 autre')).toEqual([]);expect(groups.of(4)).toBe(mine);
  // A new one takes a colour of its own and is not saved, until a tab is dropped in it.
  opened=[1,2,5,6,7];draw();setGroup.mockClear();expect(groups.gather(5,[5,6],'Cinq et 1 autre')).toEqual([5,6]);draw();
  expect(shape()).toEqual([{'Nouveau groupe':['1','2']},{'Cinq et 1 autre':['5','6']},'7']);expect(host.querySelectorAll('.tab-group')[1].className).toContain('tab-tone-amber');expect(setGroup).not.toHaveBeenCalled();
  groups.link(7,5);draw();expect(setGroup).not.toHaveBeenCalled();
  opened.push(8);draw();drag(8,left(tab(6))+10);await drop();
  expect(setGroup).toHaveBeenLastCalledWith(groups.of(5),expect.objectContaining({name:'Cinq et 1 autre',order:1}));
});

test('beyond the twenty groups an account keeps, companions still open together, unsaved (#1687)',()=>{
  const {setGroup}=window.CrmNextWorkspacePreferences;opened=[];
  for(let id=1;id<=20;id++){opened.push(id);groups.join(id,id);}draw();expect(Object.keys(stored)).toHaveLength(20);
  opened.push(21,22);expect(groups.join(21,22)).toBeNull();expect(groups.gather(21,[21,22],'Sara et 1 autre')).toEqual([21,22]);draw();
  setGroup.mockClear();opened.push(23);groups.place(23,groups.of(21));draw();expect(shape().at(-1)).toEqual({'Sara et 1 autre':['21','22','23']});expect(setGroup).not.toHaveBeenCalled();
});

test('the row shows a group from its name when the current tab fits beside it (#1687)',()=>{
  // 240 px of row: the group starts at 200, its tabs are at 260, 360 and 460.
  Object.defineProperties(host,{clientWidth:{configurable:true,get:()=>240},scrollWidth:{configurable:true,get:()=>1000}});
  jest.spyOn(HTMLElement.prototype,'offsetLeft','get').mockImplementation(function(){return left(this);});jest.spyOn(HTMLElement.prototype,'offsetWidth','get').mockImplementation(function(){return width(this);});
  opened=[1,2,3,4,5];groups.gather(4,[3,4,5],'Trois et 2 autres');
  selected=3;draw();expect(host.scrollLeft).toBe(190);selected=5;draw();expect(host.scrollLeft).toBe(390);
  selected=4;draw();expect(host.scrollLeft).toBe(290);
  Object.defineProperty(host,'clientWidth',{configurable:true,get:()=>270});selected=5;draw();selected=4;draw();expect(host.scrollLeft).toBe(200);
});
