const fs=require('fs');
const path=require('path');
const read=name=>fs.readFileSync(path.join(__dirname,'../../assets/crm-next',name),'utf8');

const leaf=(title,page,tab,show_title=true)=>({type:'url',title,icon:'fa-solid fa-circle',show_title,page,href:location.origin+'/CRM/'+page+(tab?'?tab='+tab:''),query:tab?{tab}:{}});
const action=(title,target,show_title=true)=>({type:'action',title,icon:'fa-solid fa-plus',target,show_title});
const submenu=(title,children,show_title=false)=>({type:'submenu',title,icon:'fa-solid fa-folder',show_title,children});
// The staging administrator's saved menus on 1 December 2026.
const header=[action('Créer','create'),action('Menu','toggle-nav',false)];
const adminMobile=[leaf('Calendrier','editions','',false),action('Menu','toggle-nav',false),submenu('Créer',[action('Lead','create:lead'),action('Contact','create:contact')]),
  submenu('Leads',[leaf('Voyages de groupe','leads','groupTrip'),leaf('Activites','leads','activities')]),submenu('Tableaux de bord',[leaf('Dashboard','dashboard')]),leaf('Tâches','tasks','',false)];
let N,run,current;
const titles=items=>items.map(item=>item.title);
const menu=()=>document.querySelector('#record-actions');
const entries=()=>[...menu().querySelectorAll('[role=menuitem]')].map(node=>node.textContent);
const mount=navigation=>N.mount({navigation,safeHref:href=>String(href).startsWith(location.origin)?href:'',current:()=>current,run,
  key:item=>item.page?item.page+(item.page==='leads'?':'+({groupTrip:'group',activities:'activity'}[item.query?.tab]||'group'):''):''});

beforeAll(()=>{window.eval(read('records.js'));window.eval(read('menu-nav.js'));N=window.TriplanNextMenuNav;});
beforeEach(()=>{
  const matches=HTMLElement.prototype.matches;
  jest.spyOn(HTMLElement.prototype,'matches').mockImplementation(function(selector){return selector===':popover-open'?Boolean(this.__open):matches.call(this,selector);});
  HTMLElement.prototype.showPopover=function(){this.__open=true;this.dispatchEvent(new Event('toggle'));};
  HTMLElement.prototype.hidePopover=function(){this.__open=false;this.dispatchEvent(new Event('toggle'));};
  window.PrototypeRecords.closeMenu();
  document.querySelectorAll('body > :not(#record-actions)').forEach(node=>node.remove());
  document.body.insertAdjacentHTML('afterbegin','<div id="app" class="app"><header class="crm-header"><button class="mobile-nav-toggle" data-action="toggle-nav" aria-controls="sidebar"></button><div class="header-actions"><button class="header-task">Tâches</button><button class="button primary global-create" data-action="create">Créer</button><button class="header-profile">Compte</button></div></header></div><nav class="mobile-dock" hidden><button data-action="about">Compte</button></nav>');
  run=jest.fn();current='leads:group';
});
afterEach(()=>{jest.restoreAllMocks();delete HTMLElement.prototype.showPopover;delete HTMLElement.prototype.hidePopover;});

test('slots follow CrmNavigation: the header keeps four, the dock centres Créer within five',()=>{
  const six=[1,2,3,4,5,6].map(index=>leaf('Page '+index,'page-'+index));
  const compacted=N.compact(six,4);
  expect(titles(compacted)).toEqual(['Page 1','Page 2','Page 3','Plus']);
  expect(titles(compacted[3].children)).toEqual(['Page 4','Page 5','Page 6']);
  const dock=N.mobile(adminMobile);
  expect(titles(dock)).toEqual(['Calendrier','Menu','Créer','Leads','Plus']);
  expect(titles(dock[4].children)).toEqual(['Tableaux de bord','Tâches']);
  expect(titles(N.mobile(six))).toEqual(['Page 1','Page 2','Page 3','Page 4','Plus']);
  expect(N.isCreate(adminMobile[2])).toBe(true);expect(N.isCreate(submenu('Mixte',[action('Lead','create:lead'),leaf('Tâches','tasks')]))).toBe(false);
});

test('saved actions map to the shell actions',()=>{
  expect(N.actionAttributes(action('Menu','toggle-nav'))).toBe(' data-action="toggle-nav"');
  expect(N.actionAttributes(action('Créer','create'))).toBe(' data-action="menu-create"');
  expect(N.actionAttributes(action('Lead','create:lead'))).toBe(' data-action="menu-create" data-create-type="lead"');
  expect(N.actionAttributes(action('Sortir','logout'))).toBe(' data-action="logout"');
  expect(N.actionAttributes(leaf('Tâches','tasks'))).toBe('');
});

test('the header shows the saved items between its own tools',()=>{
  mount({header,mobile:adminMobile});
  const nodes=[...document.querySelector('.header-actions').children];
  expect(nodes.map(node=>node.className)).toEqual(['header-task','button primary global-create header-menu-item','icon-button header-menu-item header-nav-toggle','header-profile']);
  const [,create,toggle]=nodes;
  expect(create.dataset.action).toBe('menu-create');expect(create.querySelector('.nav-label').textContent).toBe('Créer');
  expect(toggle.dataset.action).toBe('toggle-nav');expect(toggle.getAttribute('aria-controls')).toBe('sidebar');expect(toggle.title).toBe('Menu');expect(toggle.querySelector('.sr-only').textContent).toBe('Menu');
  mount({header:[],mobile:adminMobile});
  expect(document.querySelectorAll('.header-actions .global-create,.header-actions .header-menu-item')).toHaveLength(0);
});

test('the dock renders the role slots with Créer centred and marks the current page',()=>{
  mount({header,mobile:adminMobile});
  const dock=document.querySelector('.mobile-dock'),slots=[...dock.children];
  expect(dock.hidden).toBe(false);expect(dock.style.getPropertyValue('--dock-columns')).toBe('5');
  expect(slots.map(node=>node.style.gridColumn)).toEqual(['1','2','3','4','5']);
  expect(slots.map(node=>node.textContent)).toEqual(['Calendrier','Menu','Créer','Leads','Plus']);
  expect(slots[0].tagName).toBe('A');expect(slots[0].getAttribute('href')).toBe(location.origin+'/CRM/editions');
  expect(slots[2].classList.contains('mobile-create')).toBe(true);expect(slots[2].getAttribute('aria-haspopup')).toBe('menu');
  expect(slots[3].getAttribute('aria-current')).toBe('page');expect(slots[0].hasAttribute('aria-current')).toBe(false);
  current='editions';N.sync();
  expect(slots[0].getAttribute('aria-current')).toBe('page');expect(slots[3].hasAttribute('aria-current')).toBe(false);
  expect(document.getElementById('app').classList.contains('dock-without-menu')).toBe(false);
  mount({header,mobile:adminMobile.slice(0,3)});
  expect([...dock.children].map(node=>node.style.gridColumn)).toEqual(['2','3','4']);
});

test('without Créer the slots share the dock; without Menu the header keeps its button; an empty dock hides',()=>{
  const app=document.getElementById('app'),dock=document.querySelector('.mobile-dock');
  mount({header:[],mobile:[leaf('Leads','leads','groupTrip'),leaf('Calendrier','editions'),leaf('Externe','x')]});
  expect(dock.style.getPropertyValue('--dock-columns')).toBe('3');expect([...dock.children].map(node=>node.style.gridColumn)).toEqual(['','','']);
  expect([...dock.children].every(node=>node.classList.contains('has-label'))).toBe(true);
  expect(app.classList.contains('dock-without-menu')).toBe(true);
  mount({header:[],mobile:[{...leaf('Ailleurs','leads'),href:'https://example.com/CRM/leads'}]});
  expect(dock.children).toHaveLength(0);
  mount({header:[],mobile:[]});
  expect(dock.hidden).toBe(true);expect(app.classList.contains('no-mobile-dock')).toBe(true);
});

test('submenus open in the shared menu, drill down with Retour and run actions from their trigger',()=>{
  mount({header,mobile:adminMobile});
  const [,,create,leads,more]=document.querySelector('.mobile-dock').children;
  leads.click();
  expect(menu().getAttribute('aria-label')).toBe('Leads');expect(menu().querySelector('.record-actions-heading').textContent).toBe('Leads');
  expect(entries()).toEqual(['Voyages de groupe','Activites']);
  const group=menu().querySelector('a[aria-current=page]');expect(group.textContent).toBe('Voyages de groupe');expect(group.getAttribute('href')).toBe(location.origin+'/CRM/leads?tab=groupTrip');
  expect(leads.getAttribute('aria-expanded')).toBe('true');
  more.click();
  expect(entries()).toEqual(['Tableaux de bord','Tâches']);
  const nested=menu().querySelector('[data-menu-action="0"]');expect(nested.getAttribute('aria-haspopup')).toBe('menu');
  nested.click();
  expect(entries()).toEqual(['Retour','Dashboard']);expect(menu().querySelector('.record-actions-heading').textContent).toBe('Tableaux de bord');
  menu().querySelector('[data-menu-action="back"]').click();
  expect(entries()).toEqual(['Tableaux de bord','Tâches']);
  create.click();
  menu().querySelector('[data-menu-action="0"]').click();
  expect(run).toHaveBeenCalledWith(expect.objectContaining({target:'create:lead'}),create);
  expect(menu().__open).toBe(false);
});

test('the shared menu moves through links and buttons with the keyboard and closes on a link',()=>{
  mount({header,mobile:adminMobile});
  document.querySelector('.mobile-dock').children[4].click();
  const [submenuEntry,link]=menu().querySelectorAll('[role=menuitem]');
  expect(document.activeElement).toBe(submenuEntry);
  menu().dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true}));
  expect(document.activeElement).toBe(link);
  link.addEventListener('click',event=>event.preventDefault());link.click();
  expect(menu().__open).toBe(false);expect(run).not.toHaveBeenCalled();
});

test('on phones the page runs under the glass dock while the drawer still ends above it (#1053)',()=>{
  const css=read('styles.css'),phone=css.slice(css.lastIndexOf('@media(max-width:767px)'));
  expect(phone).toContain('.app { bottom:0; height:auto; }');
  expect(phone).toContain('.app:not(.no-mobile-dock) { --dock-space:calc(80px + env(safe-area-inset-bottom)); padding-bottom:0; }');
  expect(phone).toContain('.app :is(.record-scroll,.dashboard-scroll,.personal-page,.menu-canvas) { padding-bottom:var(--dock-space,0px); }');
  expect(phone).toContain('background:color-mix(in srgb,var(--surface) 72%,transparent); -webkit-backdrop-filter:blur(20px) saturate(160%); backdrop-filter:blur(20px) saturate(160%);');
  expect(phone).toContain('.app:not(.no-mobile-dock) .sidebar { bottom:calc(78px + env(safe-area-inset-bottom)); }');
  // Without blur, or with reduced transparency, the dock is opaque again.
  expect(phone).toContain('@supports not ((backdrop-filter:blur(1px)) or (-webkit-backdrop-filter:blur(1px))) { .mobile-dock { background:var(--surface); } }');
  expect(phone).toContain('@media (prefers-reduced-transparency:reduce) { .mobile-dock { background:var(--surface); -webkit-backdrop-filter:none; backdrop-filter:none; } }');
});
