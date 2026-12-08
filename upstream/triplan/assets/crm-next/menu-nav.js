/* Saved header and mobile menus (#623): CrmNavigation's header and mobile slots in the v2 shell. */
(() => {
  'use strict';
  const {t}=window.CrmNextI18n;
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const symbol=item=>'<i class="'+esc(item.icon||'fa-solid fa-circle')+'" aria-hidden="true"></i>';

  /** CrmNavigation::compact, ::isCreate and ::mobile: the header shows 4 slots, mobile 5 with Créer centred. */
  function compact(items,limit=5){
    if(items.length<=limit)return items;
    return [...items.slice(0,limit-1),{id:'overflow',title:t('Plus'),icon:'fa-solid fa-ellipsis',type:'submenu',target:'',children:items.slice(limit-1),show_title:false}];
  }
  function isCreate(item){
    if(item.type==='action')return item.target==='create'||String(item.target).startsWith('create:');
    return item.type==='submenu'&&(item.children||[]).length>0&&item.children.every(isCreate);
  }
  function mobile(items){
    const index=items.findIndex(isCreate);if(index<0)return compact(items);
    const rest=compact(items.filter((_,position)=>position!==index),4);
    rest.splice(Math.ceil(rest.length/2),0,items[index]);return rest;
  }
  const contains=(items,target)=>items.some(item=>item.type==='submenu'?contains(item.children||[],target):item.type==='action'&&item.target===target);

  /** The shell's data-action for a saved action; app.js runs it. */
  function actionAttributes(item){
    if(item.type!=='action')return '';
    const target=String(item.target||'');
    if(target==='toggle-nav')return ' data-action="toggle-nav"';
    if(target==='logout')return ' data-action="logout"';
    if(target==='create')return ' data-action="menu-create"';
    if(target.startsWith('create:'))return ' data-action="menu-create" data-create-type="'+esc(target.slice(7))+'"';
    return '';
  }

  let options={safeHref:()=>'',key:()=>'',current:()=>'',run:()=>{}},submenus=[];
  const keys=item=>item.type==='submenu'?(item.children||[]).flatMap(keys):[options.key(item)].filter(Boolean);
  const link=item=>item.type==='url'||item.target==='logout'?options.safeHref(item.href||''):'';

  function control(item,className){
    const visible=item.show_title!==false,content=symbol(item)+'<span class="'+(visible?'nav-label':'sr-only')+'">'+esc(item.title)+'</span>';
    const title=visible?'':' title="'+esc(item.title)+'"',current=keys(item).join(' '),marks=current?' data-nav-keys="'+esc(current)+'"':'';
    if(item.type==='submenu'){submenus.push(item);return '<button type="button" class="'+className+'" data-nav-menu="'+(submenus.length-1)+'" aria-haspopup="menu" aria-expanded="false"'+title+marks+'>'+content+'</button>';}
    const href=link(item);
    if(href)return '<a class="'+className+'" href="'+esc(href)+'"'+title+marks+'>'+content+'</a>';
    if(item.type==='url')return '';
    return '<button type="button" class="'+className+'"'+actionAttributes(item)+(item.target==='toggle-nav'?' aria-controls="sidebar"':'')+title+'>'+content+'</button>';
  }

  function header(items){
    const host=document.querySelector('.crm-header .header-actions');if(!host)return;
    host.querySelectorAll('.global-create,.header-menu-item').forEach(node=>node.remove());
    const html=compact(items,4).map(item=>{
      const create=item.type==='action'&&item.target==='create',labelled=item.show_title!==false;
      const base=create&&labelled?'button primary global-create':labelled?'button soft':'icon-button';
      return control(item,base+' header-menu-item'+(item.target==='toggle-nav'?' header-nav-toggle':''));
    }).join('');
    const profile=host.querySelector('.header-profile');
    if(profile)profile.insertAdjacentHTML('beforebegin',html);else host.insertAdjacentHTML('beforeend',html);
  }

  function dock(items){
    const nav=document.querySelector('.mobile-dock'),app=document.getElementById('app');if(!nav)return;
    const slots=mobile(items),create=slots.findIndex(isCreate);
    nav.innerHTML=slots.map(item=>control(item,(isCreate(item)?'mobile-create':'')+(item.show_title===false?'':' has-label'))).join('');
    // Créer keeps the centre column; without it the slots share the dock.
    if(create>=0)[...nav.children].forEach((node,index)=>{node.style.gridColumn=String(3+index-create);});
    nav.style.setProperty('--dock-columns',String(create>=0?5:Math.max(slots.length,1)));
    nav.hidden=!slots.length;
    app?.classList.toggle('no-mobile-dock',!slots.length);
    // No « Menu » reachable from the dock: the header keeps its own menu button.
    app?.classList.toggle('dock-without-menu',!contains(slots,'toggle-nav'));
  }

  /** Opens a saved submenu in the shared anchored menu; nested submenus drill down with « Retour ». */
  function open(trigger,item,trail=[]){
    const children=item.children||[],current=options.current();
    const entries=children.map((child,index)=>({action:String(index),label:child.title,iconClass:child.icon||'fa-solid fa-circle',href:link(child),submenu:child.type==='submenu',current:!!current&&keys(child).includes(current)}));
    if(trail.length)entries.unshift({action:'back',label:t('Retour'),iconClass:'fa-solid fa-arrow-left'});
    window.PrototypeRecords.openMenu(trigger,entries,action=>{
      if(action==='back'){open(trigger,trail.at(-1),trail.slice(0,-1));return;}
      const child=children[Number(action)];if(!child)return;
      if(child.type==='submenu')open(trigger,child,[...trail,item]);else options.run(child,trigger);
    },{label:item.title,heading:item.title});
  }
  document.addEventListener('click',event=>{
    const trigger=event.target.closest('[data-nav-menu]');if(!trigger)return;
    const item=submenus[Number(trigger.dataset.navMenu)];if(item)open(trigger,item);
  });

  /** Marks the header and dock entries leading to the current page. */
  function sync(){
    const current=options.current();
    document.querySelectorAll('[data-nav-keys]').forEach(node=>{if(current&&node.dataset.navKeys.split(' ').includes(current))node.setAttribute('aria-current','page');else node.removeAttribute('aria-current');});
  }

  function mount(next){
    options={...options,...next};submenus=[];
    const navigation=next.navigation||{};
    header(navigation.header||[]);dock(navigation.mobile||[]);sync();
  }

  window.TriplanNextMenuNav={compact,isCreate,mobile,actionAttributes,mount,sync};
})();
