const fs=require('fs'),path=require('path');
const source=fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next/row-context-menu.js'),'utf8');
let listeners,controller,options,adapter;
const settle=async()=>{for(let i=0;i<12;i++)await Promise.resolve();};
beforeEach(()=>{
 document.body.innerHTML='<div id="lead-list"><article class="lead-row" data-lead="42"><button>Ouvrir</button></article></div>';
 listeners=[];const add=document.addEventListener.bind(document);jest.spyOn(document,'addEventListener').mockImplementation((type,fn,...rest)=>{listeners.push([type,fn]);add(type,fn,...rest);});
 window.TriplanNextActions={mount:jest.fn((host,record,value)=>{options=value;controller={open:jest.fn(),refreshMenu:jest.fn(),destroy:jest.fn()};return controller;})};
 adapter={items:jest.fn(async()=>[{action:'open',label:'Ouvrir'}]),run:jest.fn(),notice:jest.fn()};
 window.eval(source);window.TriplanRowContextMenu.configure(adapter);
});
afterEach(()=>{window.TriplanRowContextMenu.close();for(const [type,fn] of listeners)document.removeEventListener(type,fn);jest.restoreAllMocks();delete window.jQuery;delete window.PrototypeUsersPage;window.CrmNextHooks.provide('rowRecord:users-page',undefined);});
test('right-click loads actions without opening the record, then keeps one menu',async()=>{
 const event=new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:91,clientY:73});document.querySelector('button').dispatchEvent(event);
 expect(event.defaultPrevented).toBe(true);expect(options.items()[0].disabled).toBe(true);expect(controller.open).toHaveBeenCalledWith(document.querySelector('article'),{x:91,y:73});
 await settle();expect(controller.refreshMenu).toHaveBeenCalledTimes(1);expect(options.items()[0].action).toBe('open');expect(adapter.run).not.toHaveBeenCalled();
 await options.run('open');expect(adapter.run).toHaveBeenCalledWith(expect.objectContaining({kind:'lead',id:42}),'open');
});
test('Shift+F10 opens the same menu from the focused row control',async()=>{
 const event=new KeyboardEvent('keydown',{key:'F10',shiftKey:true,bubbles:true,cancelable:true});document.querySelector('button').dispatchEvent(event);await settle();
 expect(event.defaultPrevented).toBe(true);expect(adapter.items).toHaveBeenCalledWith(expect.objectContaining({kind:'lead',id:42}),expect.objectContaining({signal:expect.any(AbortSignal)}));
});
test('Shift+right-click preserves the browser menu and unrelated tables are untouched',()=>{
 const event=new MouseEvent('contextmenu',{shiftKey:true,bubbles:true,cancelable:true});document.querySelector('button').dispatchEvent(event);expect(event.defaultPrevented).toBe(false);
 document.body.innerHTML='<table><tbody><tr><td>Other</td></tr></tbody></table>';expect(window.TriplanRowContextMenu.resolve(document.querySelector('td'))).toBeNull();expect(adapter.items).not.toHaveBeenCalled();
});
test('table context resolves canonical DataTables row data and preserves role slugs',()=>{
 document.body.innerHTML='<div id="evaluations-page"><table><tbody><tr><td>Avis</td></tr></tbody></table></div>';
 window.jQuery=Object.assign(()=>({DataTable:()=>({row:()=>({data:()=>({id:71})})})}),{fn:{dataTable:{isDataTable:()=>true}}});
 expect(window.TriplanRowContextMenu.resolve(document.querySelector('td'))).toEqual(expect.objectContaining({kind:'evaluation',id:71}));
 document.querySelector('div').id='users-page';window.PrototypeUsersPage={row:()=>({kind:'role',id:'crm_photo'})};window.CrmNextHooks.provide('rowRecord:users-page',row=>window.PrototypeUsersPage.row(row));expect(window.TriplanRowContextMenu.resolve(document.querySelector('td'))).toEqual(expect.objectContaining({kind:'role',id:'crm_photo'}));delete window.jQuery;
});
test('dismissal invalidates pending action loads and errors retain a retry affordance',async()=>{
 let resolve;adapter.items.mockImplementationOnce(()=>new Promise(done=>resolve=done));document.querySelector('button').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true}));window.TriplanRowContextMenu.close();resolve([]);await settle();expect(controller.refreshMenu).not.toHaveBeenCalled();
 adapter.items.mockRejectedValueOnce(Error('Réseau indisponible'));document.querySelector('button').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true}));await settle();expect(options.items()[0].action).toBe('retry');expect(adapter.notice).toHaveBeenCalledWith('Réseau indisponible');
});

test('edition compact rows resolve their edition and calendar week rows never impersonate an item',()=>{
 document.body.innerHTML='<div id="editions-page"><article class="edition-list-row"><button data-edition-record="61"><strong>Atlas</strong></button></article><div class="fc"><table><tbody><tr><td class="blank-day"></td><td><a data-edition-record="62">Rif</a></td></tr></tbody></table></div></div>';
 expect(window.TriplanRowContextMenu.resolve(document.querySelector('strong'))).toEqual(expect.objectContaining({kind:'edition',id:61}));
 expect(window.TriplanRowContextMenu.resolve(document.querySelector('.blank-day'))).toBeNull();expect(window.TriplanRowContextMenu.resolve(document.querySelector('a'))).toBeNull();
 document.querySelector('article').classList.add('skeleton-host');expect(window.TriplanRowContextMenu.resolve(document.querySelector('strong'))).toBeNull();
});

test('edition table rows use canonical DataTables data from pinned or ordinary cells',()=>{
 document.body.innerHTML='<div id="editions-page"><div id="edition-table-region" class="table-region"><div id="edition-datatable"><table id="editions-workspace-table"><tbody><tr><td data-column-pin="left"><button class="table-contact-link" data-edition-record="61">Atlas</button></td><td>24 places</td></tr></tbody></table></div></div></div>';
 window.jQuery=Object.assign(()=>({DataTable:()=>({row:()=>({data:()=>({id:61})})})}),{fn:{dataTable:{isDataTable:table=>table.id==='editions-workspace-table'}}});
 for(const target of document.querySelectorAll('td,button'))expect(window.TriplanRowContextMenu.resolve(target)).toEqual(expect.objectContaining({kind:'edition',id:61}));
});

test('related travelers use their own lead rather than their containing lead',()=>{
 document.querySelector('article').insertAdjacentHTML('beforeend','<button class="related-person" data-lead="51"><span>Voyageur lié</span></button>');
 const related=document.querySelector('.related-person');expect(window.TriplanRowContextMenu.resolve(related.firstChild)).toEqual({row:related,kind:'lead',id:51});
});

test('inline editors keep their native text-editing menu',()=>{
 document.querySelector('article').insertAdjacentHTML('beforeend','<input type="text" value="Brouillon"><input type="checkbox">');
 expect(window.TriplanRowContextMenu.resolve(document.querySelector('input[type=text]'))).toBeNull();
 expect(window.TriplanRowContextMenu.resolve(document.querySelector('input[type=checkbox]'))).toEqual(expect.objectContaining({kind:'lead',id:42}));
});

test('native dismissal aborts reads silently and an action can still run after menu dismissal',async()=>{
 let reject;adapter.items.mockImplementationOnce(()=>new Promise((_done,fail)=>reject=fail));
 const ref=window.TriplanRowContextMenu.resolve(document.querySelector('button')),task=window.TriplanRowContextMenu.open(ref),closed=controller;
 const signal=adapter.items.mock.calls[0][1].signal;options.onClose();expect(signal.aborted).toBe(true);expect(closed.destroy).not.toHaveBeenCalled();
 reject(Error('Request aborted'));await task;expect(adapter.notice).not.toHaveBeenCalled();expect(closed.refreshMenu).not.toHaveBeenCalled();
 await window.TriplanRowContextMenu.open(ref);expect(closed.destroy).toHaveBeenCalledTimes(1);
 options.onClose();await options.run('open');expect(adapter.run).toHaveBeenCalledWith(ref,'open');
});

test('a newer row menu wins a read race and detached rows cannot leave loading popovers',async()=>{
 let resolve;adapter.items.mockImplementationOnce(()=>new Promise(done=>resolve=done));
 const ref=window.TriplanRowContextMenu.resolve(document.querySelector('button')),first=window.TriplanRowContextMenu.open(ref),old=controller;
 const signal=adapter.items.mock.calls[0][1].signal;
 await window.TriplanRowContextMenu.open(ref,{x:25,y:35});expect(signal.aborted).toBe(true);expect(old.destroy).toHaveBeenCalledTimes(1);
 resolve([{action:'stale'}]);await first;expect(old.refreshMenu).not.toHaveBeenCalled();expect(options.items()[0].action).toBe('open');
 adapter.items.mockImplementationOnce(()=>new Promise(done=>resolve=done));const detached=window.TriplanRowContextMenu.open(ref);ref.row.remove();resolve([]);await detached;
 expect(controller.destroy).toHaveBeenCalledTimes(1);expect(controller.refreshMenu).not.toHaveBeenCalled();
});

test('retry reloads the same anchored menu without dispatching a record action',async()=>{
 adapter.items.mockRejectedValueOnce(Error('Réseau indisponible'));
 const ref=window.TriplanRowContextMenu.resolve(document.querySelector('button'));await window.TriplanRowContextMenu.open(ref,{x:40,y:50});
 await options.run('retry');expect(adapter.items).toHaveBeenCalledTimes(2);expect(controller.open).toHaveBeenLastCalledWith(ref.row,{x:40,y:50});expect(options.items()[0].action).toBe('open');expect(adapter.run).not.toHaveBeenCalled();
});
