const fs=require('fs'),path=require('path');
const read=name=>fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next',name),'utf8');
const wait=()=>new Promise(resolve=>setTimeout(resolve,0));
const settle=async()=>{for(let i=0;i<8;i++)await wait();};
const item=(id,title,extra={})=>({id,title,show_title:true,icon:'fa-solid fa-circle',type:'url',target:'/CRM/'+id,children:[],...extra});
const group=(id,title,children)=>item(id,title,{type:'submenu',target:'',children});
const adminMenu=()=>({id:'legacy-administrator',name:'Administrateur',roles:[{id:'administrator',name:'Administrateur'}],surfaces:{
  header:[item('create','Créer',{type:'action',target:'create'})],
  desktop:[group('crm','Relation client',[item('leads','Leads'),item('contacts','Contacts')]),group('organisation','Organisation',[item('editions','Éditions')]),group('settings','Configuration',[item('menu-builder','Menus',{target:'/CRM/menu-builder'})])],
  mobile:['home','calendar','leads','tasks','profile','users'].map(id=>item(id,id)).concat([item('create','Créer',{type:'action',target:'create'})])}});
const salesMenu=()=>({id:'menu-sales',name:'Commercial',roles:[{id:'commercial',name:'Commercial'}],surfaces:{header:[],desktop:[item('leads','Leads')],mobile:[]}});
const catalogue={icons:{'fa-solid fa-list-check':'list check tasks','fa-solid fa-phone':'phone call','fa-solid fa-folder':'folder'},pages:[{title:'Leads',url:'/CRM/leads'},{title:'Tâches',url:'/CRM/tasks'},{title:'Éditions',url:'/CRM/editions'}],
  actions:[{value:'create',label:'Ouvrir le menu de création',icon:'fa-solid fa-plus'},{value:'logout',label:'Se déconnecter',icon:'fa-solid fa-right-from-bracket'}]};

let M;
beforeEach(()=>{delete window.TriplanNextMenus;window.eval(read('menu-nav.js'));window.eval(read('menu-data.js'));M=window.TriplanNextMenus;});

describe('menu tree rules',()=>{
  test('moves keep siblings unique, respect depth, refuse cycles and keep protected admin entries in place',()=>{
    const menu=adminMenu();
    M.move(menu,'desktop','editions','crm',1);
    expect(menu.surfaces.desktop[0].children.map(row=>row.id)).toEqual(['leads','editions','contacts']);
    expect(M.canPlace(menu,'desktop','crm','crm').ok).toBe(false);
    expect(M.canPlace(menu,'desktop','settings','crm')).toMatchObject({ok:false,reason:expect.stringContaining('premier niveau')});
    expect(M.canPlace(menu,'desktop','menu-builder',null)).toMatchObject({ok:false,reason:expect.stringContaining('Configuration')});
    expect(M.canPlace(menu,'desktop','leads','organisation').ok).toBe(true);
    menu.surfaces.desktop[1].children.push(item('leads-2','Leads'));
    expect(M.canPlace(menu,'desktop','leads','organisation')).toMatchObject({ok:false,reason:'« Leads » existe déjà à ce niveau.'});
    let deep=group('d1','D1',[]),cursor=deep;for(let level=2;level<=8;level++){const next=group('d'+level,'D'+level,[]);cursor.children.push(next);cursor=next;}
    menu.surfaces.desktop.push(deep);
    expect(M.canPlace(menu,'desktop','contacts','d8')).toMatchObject({ok:false,reason:'Un menu a 8 niveaux au maximum.'});
    expect(()=>M.removeItem(menu,'desktop','settings')).toThrow('protégé');
  });

  test('keyboard steps move up, down, into the previous sub-menu and out of the parent',()=>{
    const menu=adminMenu();
    expect(M.step(menu,'desktop','contacts','up')).toEqual({parentId:'crm',index:0});
    expect(M.step(menu,'desktop','contacts','out')).toEqual({parentId:null,index:1});
    expect(menu.surfaces.desktop.map(row=>row.id)).toEqual(['crm','contacts','organisation','settings']);
    expect(M.step(menu,'desktop','contacts','in')).toEqual({parentId:'crm',index:1});
    expect(M.step(menu,'desktop','crm','up')).toBeNull();
    expect(M.step(menu,'desktop','leads','in')).toBeNull();
  });

  test('insert, update and problems mirror the server rules',()=>{
    const menu=adminMenu();
    const added=M.insert(menu,'desktop','organisation',{title:'Tâches',show_title:true,icon:'fa-solid fa-list-check',type:'url',target:'/CRM/tasks'});
    expect(added).toMatchObject({id:'taches',children:[]});
    expect(()=>M.insert(menu,'desktop','organisation',{title:'tâches ',type:'url',target:'/CRM/tasks'})).toThrow('existe déjà');
    expect(()=>M.update(menu,'desktop','settings',{type:'url'})).toThrow('premier niveau');
    expect(()=>M.update(menu,'desktop','crm',{type:'url'})).toThrow('Videz ce sous-menu');
    M.insert(menu,'desktop',null,{title:'Vide',type:'submenu',icon:'fa-solid fa-folder',target:''});
    expect(M.problems(menu)).toEqual([{surface:'desktop',id:'vide',message:'Ajoutez un élément dans le sous-menu « Vide ».'}]);
    expect(M.problems({...menu,name:' '})[0].message).toBe('Donnez un nom au menu.');
  });

  test('header and mobile previews follow CrmNavigation overflow rules, and access changes list page titles',()=>{
    const menu=adminMenu(),dock=M.mobile(menu.surfaces.mobile);
    expect(dock.map(row=>row.id)).toEqual(['home','calendar','create','leads','overflow']);
    expect(dock[4].children.map(row=>row.id)).toEqual(['tasks','profile','users']);
    expect(M.compact(['a','b','c','d','e'].map(id=>item(id,id)),4).map(row=>row.id)).toEqual(['a','b','c','overflow']);
    const pages=[...catalogue.pages,{title:'Destinations',url:'/CRM/destination'}],after=M.clone(menu);
    M.insert(after,'desktop','organisation',{title:'Destinations',type:'url',target:'/CRM/destination',icon:'fa-solid fa-folder'});M.removeItem(after,'desktop','leads');
    // Leads is still linked from the mobile surface, so its access is kept.
    expect(M.accessChanges(menu,after,pages)).toEqual({gained:['Destinations'],lost:[]});
    after.surfaces.mobile=after.surfaces.mobile.filter(row=>row.id!=='leads');
    expect(M.accessChanges(menu,after,pages)).toEqual({gained:['Destinations'],lost:['Leads']});
  });
});

describe('live menu editor',()=>{
  let host,editor,requests,confirm,notice,library;
  const respond=(data,status=200)=>({ok:status<400,status,json:async()=>({success:status<400,data})});
  beforeEach(async()=>{
    document.body.innerHTML='<span class="brand-name"> Acme &amp; <b>Co</b> </span><main id="host"></main>';host=document.querySelector('#host');requests=[];
    library={menus:[adminMenu(),salesMenu()],revision:4,preferences:{},can_manage:true};
    window.TriplanNextConfig={ajaxUrl:'/wp-admin/admin-ajax.php',nonce:'n0nce'};
    window.CSS={escape:value=>String(value)};
    HTMLDialogElement.prototype.showModal=function(){this.open=true;};HTMLDialogElement.prototype.close=function(){this.open=false;};
    window.PrototypeSegments={html:(label,items,value,{attribute})=>'<div class="crm-segments">'+items.map(([key,text])=>'<button type="button" '+attribute+'="'+key+'" aria-pressed="'+(key===value)+'">'+text+'</button>').join('')+'</div>',mount:()=>()=>{}};
    window.PrototypeControls={enhance:jest.fn(),release:jest.fn()};
    window.fetch=jest.fn(async(_url,{body})=>{requests.push(body);const action=body.get('action');
      if(action==='crm_menus_list')return respond({...library,catalogue});
      if(action==='crm_menus_save'){const menu=JSON.parse(body.get('menu'));library.menus=library.menus.map(row=>row.id===menu.id?{...row,...menu}:row);library.revision++;return respond({...library,saved_id:menu.id});}
      return respond({message:'?'},400);});
    confirm=jest.fn(async()=>true);notice=jest.fn();
    window.eval(read('transport.js')); // captures the fetch stub above (#1187)
    window.eval(read('menu-editor.js'));editor=window.TriplanNextMenuEditor.mount(host,{notice,confirm});await editor.ready;await settle();
  });
  afterEach(()=>{editor.destroy();document.querySelectorAll('dialog').forEach(node=>node.remove());});
  const node=(id,surface)=>host.querySelector('[data-node="'+id+'"]'+(surface?'[data-surface="'+surface+'"]':''));
  const panel=()=>host.querySelector('[data-menu-panel]');
  const submit=()=>panel().querySelector('form').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));
  const choose=(name,value)=>{const input=panel().querySelector('[name="'+name+'"]');input.value=value;input.dispatchEvent(new Event('change',{bubbles:true}));};
  const pick=(name,value)=>{const input=panel().querySelector('[name="'+name+'"][value="'+value+'"]');input.checked=true;input.dispatchEvent(new Event('change',{bubbles:true}));};
  const type=(name,value)=>{const input=panel().querySelector('[name="'+name+'"]');input.value=value;input.dispatchEvent(new Event('input',{bubbles:true}));};
  const key=(element,name)=>element.dispatchEvent(new KeyboardEvent('keydown',{key:name,altKey:true,bubbles:true}));

  test('renders the real navigation shapes with protected entries and no unsaved changes',()=>{
    expect(Object.fromEntries(requests[0])).toMatchObject({action:'crm_menus_list',catalogue:'1',nonce:'n0nce'});
    expect([...host.querySelectorAll('[data-tree="desktop"] > .menu-node')].map(row=>row.dataset.node)).toEqual(['crm','organisation','settings']);
    expect(node('menu-builder').querySelector('.menu-node-lock')).not.toBeNull();
    expect(node('crm').querySelector('.nav-item.menu-node-item')).not.toBeNull();
    // The shell turns .sidebar into a hidden drawer below 1000px; the canvas must keep its own frame.
    expect(host.querySelector('.menu-canvas-sidebar').classList.contains('sidebar')).toBe(false);
    // The preview copies the sidebar wordmark the renderer filled in, as text (#1017).
    expect(host.querySelector('.menu-canvas-brand').innerHTML).toBe('Acme &amp; Co');
    expect(host.querySelector('[data-menu-save]').disabled).toBe(true);
    expect(host.querySelector('[data-menu-delete]').disabled).toBe(true);
    expect(host.querySelector('.menu-editor-meta').textContent).toContain('Utilisé par : Administrateur');
    // Settings open inline, under the header builder, not in a dialog.
    expect(host.querySelector('.menu-canvas-main > .menu-canvas-header + [data-menu-panel].is-idle')).not.toBeNull();
  });

  test('each canvas column scrolls on its own and the editor fills the page',()=>{
    const css=read('menu-editor.css');
    expect(css).toMatch(/\.menu-canvas-sidebar \{[^}]*overflow:auto/);
    expect(css).toMatch(/\.menu-canvas-main \{[^}]*overflow:auto/);
    expect(css).toMatch(/\.menu-editor \{[^}]*min-height:0; height:100%/);
    expect(css).toMatch(/\.menu-canvas \{[^}]*flex:1 1 auto; min-width:0; min-height:0/);
  });

  test('a sub-menu folds and unfolds from its own button without opening its settings',()=>{
    const toggle=node('crm').querySelector('[data-collapse]');
    expect(toggle.getAttribute('aria-expanded')).toBe('true');expect(toggle.getAttribute('aria-controls')).toBe('menu-group-desktop-crm');
    toggle.click();
    expect(node('crm').querySelector('[data-children="crm"]').hidden).toBe(true);
    expect(node('crm').getAttribute('aria-expanded')).toBe('false');
    expect(node('crm').querySelector('[data-collapse]').getAttribute('aria-label')).toBe('Déplier « Relation client »');
    expect(panel().classList.contains('is-idle')).toBe(true);
    node('crm').querySelector('[data-collapse]').click();
    expect(node('crm').querySelector('[data-children="crm"]').hidden).toBe(false);
  });

  test('the add wizard walks through behaviour, target and appearance inline, then inserts the element',async()=>{
    host.querySelector('[data-menu-add="desktop"][data-parent="organisation"]').click();
    expect(document.querySelector('dialog')).toBeNull();
    expect(panel().querySelector('small').textContent).toBe('Menu latéral › Organisation');
    expect([...panel().querySelectorAll('.menu-wizard-steps li')].map(row=>row.textContent)).toEqual(['Comportement','Cible','Titre et icône']);
    submit();submit();
    expect(panel().querySelector('.menu-panel-error').textContent).toBe('Choisissez une page du CRM.');
    // The target is the CRM's own select, enhanced into the shared picker.
    const select=panel().querySelector('select[name="menu-target"]');
    expect([...select.options].map(option=>option.textContent)).toEqual(['Choisir une page…','Leads — /CRM/leads','Tâches — /CRM/tasks','Éditions — /CRM/editions']);
    expect(window.PrototypeControls.enhance).toHaveBeenLastCalledWith(host);
    choose('menu-target','/CRM/tasks');submit();
    expect(panel().querySelector('[name="title"]').value).toBe('Tâches');
    expect(panel().querySelector('[name="icon-query"]').closest('.field')).not.toBeNull();
    type('icon-query','check');
    expect([...panel().querySelectorAll('[data-icon]')].map(option=>option.dataset.icon)).toEqual(['fa-solid fa-list-check']);
    panel().querySelector('[data-icon="fa-solid fa-list-check"]').click();
    submit();
    expect(panel().classList.contains('is-idle')).toBe(true);
    expect(node('taches').closest('[data-children]').dataset.children).toBe('organisation');
    expect(node('taches').querySelector('.menu-node-item i').className).toBe('fa-solid fa-list-check');
    expect(document.activeElement).toBe(node('taches').querySelector('[data-edit]'));
    expect(host.querySelector('[data-menu-save]').disabled).toBe(false);
  });

  test('a sub-menu skips the target step; the edit form changes settings and protects locked entries',async()=>{
    host.querySelector('[data-menu-add="desktop"][data-parent=""]').click();
    pick('menu-type','submenu');submit();
    expect(panel().querySelector('[aria-current="step"]').textContent).toBe('Titre et icône');
    type('title','Pilotage');submit();
    expect(notice).toHaveBeenCalledWith('Ajoutez maintenant un élément dans « Pilotage ».');
    node('leads').querySelector('[data-edit]').click();
    expect(node('leads').classList.contains('is-selected')).toBe(true);
    expect(panel().querySelector('h3').textContent).toBe('Régler « Leads »');
    pick('menu-type','action');
    expect(panel().querySelector('select[name="menu-target"]').options[1].textContent).toBe('Ouvrir le menu de création');
    pick('menu-type','url');choose('menu-target','/CRM/leads');
    type('title','Mes leads');submit();
    expect(node('leads').querySelector('.nav-label').textContent).toBe('Mes leads');
    node('settings').querySelector('[data-edit]').click();
    expect(panel().querySelector('[data-panel-delete]')).toBeNull();
    expect([...panel().querySelectorAll('[name="menu-type"]')].every(input=>input.disabled)).toBe(true);
    panel().querySelector('[name="title"]').dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));
    expect(panel().classList.contains('is-idle')).toBe(true);
    expect(document.activeElement).toBe(node('settings').querySelector('[data-edit]'));
  });

  test('saving lists roles and access changes, posts the menu with its revision, and keeps a refused save visible',async()=>{
    host.querySelector('[data-menu-select]').value='menu-sales';host.querySelector('[data-menu-select]').dispatchEvent(new Event('change',{bubbles:true}));await settle();
    host.querySelector('[data-menu-add="desktop"][data-parent=""]').click();
    submit();choose('menu-target','/CRM/tasks');submit();submit();
    host.querySelector('[data-menu-save]').click();await settle();
    expect(confirm).toHaveBeenLastCalledWith(expect.objectContaining({title:'Enregistrer « Commercial » ?',details:[{label:'Rôles',value:'Commercial'},{label:'Pages ajoutées',value:'Tâches'}]}));
    const body=requests.find(request=>request.get('action')==='crm_menus_save');
    expect(body.get('revision')).toBe('4');
    expect(JSON.parse(body.get('menu')).surfaces.desktop.map(row=>row.id)).toEqual(['leads','taches']);
    expect(notice).toHaveBeenCalledWith('Menu enregistré. Les accès s’appliquent au prochain chargement de page.');
    expect(host.querySelector('[data-menu-save]').disabled).toBe(true);
    window.fetch.mockImplementationOnce(async()=>respond({message:'Les menus ont été modifiés ailleurs.'},409));
    host.querySelector('[data-menu-add="desktop"][data-parent=""]').click();
    submit();choose('menu-target','/CRM/editions');submit();submit();
    host.querySelector('[data-menu-save]').click();await settle();
    expect(host.querySelector('.menu-editor-error').textContent).toContain('modifiés ailleurs');
    expect(host.querySelector('[data-menu-save]').disabled).toBe(false);
  });

  test('keyboard moves are announced and problems block saving',async()=>{
    const grip=node('contacts').querySelector('[data-grip]');grip.focus();
    key(grip,'ArrowUp');
    expect([...node('crm').querySelectorAll(':scope > .menu-node-children > .menu-node')].map(row=>row.dataset.node)).toEqual(['contacts','leads']);
    expect(host.querySelector('[data-menu-live]').textContent).toBe('« Contacts » en position 1 dans « Relation client ».');
    expect(document.activeElement).toBe(node('contacts').querySelector('[data-grip]'));
    key(node('editions').querySelector('[data-grip]'),'ArrowLeft');
    host.querySelector('[data-menu-save]').click();await settle();
    expect(host.querySelector('.menu-editor-error').textContent).toContain('« Organisation »');
    expect(node('organisation').hasAttribute('data-problem')).toBe(true);
    expect(confirm).not.toHaveBeenCalled();
  });

  test('the mobile bar is edited in the phone: slots, « Plus », sub-menus and the same inline settings',async()=>{
    host.querySelector('[data-menu-device="mobile"]').click();
    const slots=()=>[...host.querySelectorAll('[data-dock] > *')];
    const popup=()=>host.querySelector('.menu-phone-popup');
    expect(slots().map(slot=>slot.querySelector('.menu-dock-slot').title)).toEqual(['home','calendar','Créer','leads','Plus (automatique)']);
    expect(slots().map(slot=>slot.style.gridColumn)).toEqual(['1','2','3','4','5']);
    expect(popup()).toBeNull();
    // A slot is its own handle: clicking sets it, Alt + ←/→ moves it along the bar.
    node('home','mobile').querySelector('[data-edit]').click();
    expect(panel().querySelector('h3').textContent).toBe('Régler « home »');expect(panel().querySelector('small').textContent).toBe('Barre mobile');
    expect(node('home','mobile').classList.contains('is-selected')).toBe(true);
    key(node('home','mobile').querySelector('[data-grip]'),'ArrowRight');
    expect(slots().map(slot=>slot.querySelector('.menu-dock-slot').title).slice(0,2)).toEqual(['calendar','home']);
    expect(host.querySelector('[data-menu-live]').textContent).toBe('« home » en position 2 dans « Barre mobile ».');
    // « Plus » lists the slots past the bar, editable in place.
    host.querySelector('[data-phone-open="overflow"]').click();
    expect([...popup().querySelectorAll('.menu-node')].map(row=>row.dataset.node)).toEqual(['tasks','profile','users']);
    expect(popup().querySelector('[data-children=""]')).not.toBeNull();
    node('tasks','mobile').querySelector('[data-edit]').click();
    expect(panel().querySelector('h3').textContent).toBe('Régler « tasks »');expect(popup().getAttribute('aria-label')).toBe('Plus');
    // A sub-menu added to the bar opens above the dock with its own « Ajouter ».
    host.querySelector('[data-menu-add="mobile"][data-parent=""]').click();
    pick('menu-type','submenu');submit();type('title','Raccourcis');submit();
    expect(popup().getAttribute('aria-label')).toBe('Raccourcis');
    expect(popup().querySelector('[data-menu-add="mobile"][data-parent="raccourcis"]')).not.toBeNull();
    // In « Plus » (a vertical list) Alt + ↓ moves down and Alt + → enters the previous sub-menu.
    host.querySelector('[data-phone-open="overflow"]').click();
    key(node('users','mobile').querySelector('[data-grip]'),'ArrowDown');
    key(node('users','mobile').querySelector('[data-grip]'),'ArrowDown');
    key(node('users','mobile').querySelector('[data-grip]'),'ArrowRight');
    expect(node('users','mobile').closest('[data-children]').dataset.children).toBe('raccourcis');
    expect(popup().getAttribute('aria-label')).toBe('Plus');
    expect(document.activeElement).toBe(node('users','mobile').querySelector('[data-grip]'));
  });

  test('readers without menu rights see the menu without editing controls',async()=>{
    editor.destroy();library.can_manage=false;host.innerHTML='';
    editor=window.TriplanNextMenuEditor.mount(host,{notice,confirm});await editor.ready;await settle();
    expect(host.querySelector('[data-grip]')).toBeNull();expect(host.querySelector('[data-menu-add]')).toBeNull();expect(host.querySelector('[data-menu-save]')).toBeNull();
    expect(node('leads').querySelector('[data-edit]').disabled).toBe(true);
    expect(host.querySelector('[data-menu-panel]')).toBeNull();
    expect(node('crm').querySelector('[data-collapse]')).not.toBeNull();
    expect(host.querySelector('.menu-editor-meta').textContent).toContain('Lecture seule');
  });
});
