/**
 * Another CRM Next application (#1094): the neutral core shell (shell.html), its core scripts, the generic modules'
 * entry files and a minimal application entry, without any Triplan file. Tasks, users and roles open in tabs
 * through the shared workspace (workspace-host.js). The application contract is in docs/crm-next-core.md.
 */
const fs = require('fs');
const path = require('path');

const BUNDLE = path.resolve(__dirname, '../../assets/crm-next');
const read = name => fs.readFileSync(path.join(BUNDLE, name), 'utf8');
const flush = async () => { for (let i = 0; i < 100; i++) await Promise.resolve(); };
const manifest = JSON.parse(read('core-manifest.json'));
const owners = new Map(manifest.core.map(name => [name, 'core']));
Object.entries(manifest.modules).forEach(([module, spec]) => spec.files.forEach(name => owners.set(name, module)));
const ownerOf = name => owners.get(name) || [...owners].find(([prefix]) => prefix.endsWith('/') && name.startsWith(prefix))?.[1] || 'triplan';
const shell = read('shell.html');
const CORE_SCRIPTS = [...shell.matchAll(/<script defer src="([^"]+)"/g)].map(match => match[1]);
// The modules' entry files, in the order core-manifest.json gives them after the workspace (#1304).
const MODULE_ENTRIES = manifest.shellOrder.flatMap(module => manifest.modules[module].shell['workspace-host.js'] || []);

// The minimal application entry of docs/crm-next-core.md: one default kind, one collection page, then start().
const APPLICATION = `(() => {
  const host = window.CrmNextHost, W = window.CrmNextWorkspace;
  host.kind('note', {default: true, icon: 'note-sticky', label: 'note', shape: 'workspace',
    load: id => window.NotesApi.get(Number(id)),
    companions: note => note.together,
    render: note => '<section class="card">' + window.CrmNextRecords.head({avatar: {icon: 'note-sticky'},
      name: note.name, kind: 'Note', id: note.id}) + '</section>'});
  host.page('notes', {match: () => true, list: 'notes', mount: () => {
    W.region('notes', 'notes-page').hidden = false;
    window.CrmNextLayout.prepare('notes', {hasTabs: false});
  }});
  W.extend({header() { window.NotesApi.headers = (window.NotesApi.headers || 0) + 1; }});
  host.start();
})();`;

const originalLocation = Object.getOwnPropertyDescriptor(window, 'location');
let listeners, evaluated, loaded, offline, taskApi, usersApi;
const task = {id: 41, title: 'Rappeler', type: 'general', status: 'in_progress', priority: 'normal', due_at: 0, updated_at: 2, owner_id: 8, creator_id: 8, reviewer_id: 0,
  assignee_ids: [9], assignees: [{id: 9, name: 'Agent'}], watcher_ids: [], instructions: '', relations: [], items: [],
  permissions: {manage: true, work: true, review: false, validate: false}, progress: {resolved: 0, total: 0}, version: 3, overdue: false};
const user = {id: 12, kind: 'user', name: 'Sara Test', first_name: 'Sara', last_name: 'Test', username: 'sara', email: 'sara@example.test', phone: '', roles: ['commercial'], status: 'team', version: 'v1', canEdit: true};
const role = {id: 'crm_photo', kind: 'role', name: 'Photographe', system: false, users_count: 0, active_users_count: 0, version: 'r1', canEdit: true, can_delete: true,
  access: {allowed: true, protected: false}, menu_id: 'staff', menu_revision: 2, edition_team: {enabled: false, color: '#7c3aed', scoutColor: '#2563eb'}, action_permissions: {}};
const evaluate = name => { evaluated.push(name); window.eval(read(name)); };

beforeEach(() => {
  Object.defineProperty(window, 'location', {configurable: true, value: {href: 'http://localhost/CRM/notes', origin: 'http://localhost', assign: jest.fn()}});
  listeners = []; evaluated = []; loaded = []; offline = false; sessionStorage.clear();
  document.body.innerHTML = shell.split('<body>')[1].split('</body>')[0];
  [document, window].forEach(target => { const add = target.addEventListener.bind(target); jest.spyOn(target, 'addEventListener').mockImplementation((type, callback, options) => { listeners.push([target, type, callback, options]); add(type, callback, options); }); });
  window.matchMedia = () => ({matches: false, addEventListener: () => {}, removeEventListener: () => {}});
  window.ResizeObserver = class { observe() {} disconnect() {} };
  window.structuredClone = value => JSON.parse(JSON.stringify(value));
  window.crypto.randomUUID = () => 'generic-key';
  for (const name of ['CrmNextTaskData', 'CrmNextTasks', 'CrmNextTaskPage', 'CrmNextUserData', 'CrmNextUsers', 'CrmNextUsersPage', 'CrmNextWorkspace', 'TriplanNextApp', 'TriplanNextData', 'PrototypeWorkspace']) delete window[name];
  window.NotesApi = {get: jest.fn(async id => ({id, name: 'Note ' + id}))};
  taskApi = {config: jest.fn(async () => ({statuses: {in_progress: 'En cours'}, types: {general: 'Tâche générale'}, priorities: {normal: 'Normale'}, members: [{id: 9, name: 'Agent'}, {id: 8, name: 'Responsable'}]})),
    get: jest.fn(async () => window.CrmNextTaskData.task(task)), history: jest.fn(async () => [])};
  usersApi = {context: jest.fn(async () => ({roles: {commercial: 'Commercial'}, statuses: {team: 'Team'}, phone_countries: [], can_manage_roles: true, menu_library: {revision: 2, menus: []}, action_catalog: []})),
    get: jest.fn(async (kind, id) => ({...(kind === 'role' ? role : user), id: kind === 'role' ? String(id) : Number(id)}))};
  // The modules load their scripts on first use: data adapters are stubbed, record renderers are the real ones.
  const append = document.head.append.bind(document.head);
  jest.spyOn(document.head, 'append').mockImplementation(node => {
    append(node); if (node.tagName !== 'SCRIPT') return;
    // assets.js (core) turns a file name into its versioned URL.
    const name = new URL(node.getAttribute('src'), 'http://localhost/').pathname.slice(1); loaded.push(name);
    if (offline) { queueMicrotask(() => node.onerror()); return; }
    if (name === 'task-data.js') { evaluate(name); Object.assign(window.CrmNextTaskData, taskApi); }
    else if (name === 'tasks.js' || name === 'users.js') evaluate(name);
    else if (name === 'user-data.js') window.CrmNextUserData = usersApi;
    else if (name === 'task-page.js') window.CrmNextTaskPage = {mount: jest.fn(), selected: jest.fn()};
    else if (name === 'users-page.js') window.CrmNextUsersPage = {mount: jest.fn(), selected: jest.fn(), hasPending: () => false};
    node.onload();
  });
});

afterEach(() => {
  window.CrmNextTabs?.destroy?.();
  listeners.forEach(([target, type, callback, options]) => target.removeEventListener(type, callback, options));
  jest.restoreAllMocks(); Object.defineProperty(window, 'location', originalLocation);
  document.head.querySelectorAll('script,link').forEach(node => node.remove()); document.body.replaceChildren();
  delete window.NotesApi; delete HTMLElement.prototype.showPopover; delete HTMLElement.prototype.hidePopover;
});

async function boot(config = {}) {
  window.CrmNextConfig = {user: {id: 9, name: 'Agent', initials: 'A'}, environment: 'Test', baseUrl: 'http://localhost/CRM/', allowedPages: ['notes'],
    route: {page: 'notes', query: {}, title: 'Notes'}, navigation: {desktop: []}, creationTypes: {}, ...config};
  CORE_SCRIPTS.forEach(evaluate);
  MODULE_ENTRIES.forEach(evaluate);
  window.eval(APPLICATION);
  await flush();
}

test('the core shell holds only core files and neutral texts', () => {
  expect(CORE_SCRIPTS).toContain('workspace-host.js');
  const files = [...shell.matchAll(/(?:src|href)="([^"?#]+)"/g)].map(match => match[1]).filter(name => !/^(data:|#|\.\/)/.test(name));
  expect(files.filter(name => ownerOf(name) !== 'core')).toEqual([]);
  expect(new RegExp(manifest.vocabulary.pattern, 'i').test(shell)).toBe(false);
  expect(document.querySelector('.page-title').textContent).toBe('');
  expect(document.querySelector('.expanded-nav').children).toHaveLength(0);
  expect(document.querySelector('.list-pane').getAttribute('aria-label')).toBe('Liste des fiches');
});

test('a minimal application opens a task, a user and a role in tabs with core and module files only', async () => {
  await boot();
  expect(document.querySelector('.page-title').textContent).toBe('Notes');
  expect(document.querySelector('#app').hasAttribute('data-layout-pending')).toBe(false);
  expect(document.querySelector('.list-pane').getAttribute('aria-label')).toBe('Liste des notes');
  expect(window.NotesApi.headers).toBe(1);

  const W = window.CrmNextWorkspace;
  await W.open(41, 'task'); await flush();
  await W.open(12, 'user'); await flush();
  await W.open('crm_photo', 'role'); await flush();
  expect(W.opened()).toEqual(['task:41', 'user:12', 'role:crm_photo']);
  expect(W.selected()).toBe('role:crm_photo');
  expect([...document.querySelectorAll('#record-tabs .record-tab')].map(tab => tab.dataset.tabId)).toEqual(['task:41', 'user:12', 'role:crm_photo']);
  expect([...document.querySelectorAll('#record-tabs .record-tab [data-open-key]')].map(button => button.textContent.trim())).toEqual(['Rappeler', 'Sara Test', 'Photographe']);
  expect(document.querySelector('#workspace').getAttribute('aria-label')).toBe('Fiche rôle');
  expect(taskApi.get).toHaveBeenCalledWith(41);
  expect(usersApi.get.mock.calls).toEqual([['user', 12], ['role', 'crm_photo']]);
  expect(document.querySelector('#record-content .user-workspace')).not.toBeNull();

  // Back to the task: its record renders again from the tab.
  document.querySelector('#record-tabs [data-open-key="task:41"]').click(); await flush();
  expect(W.selected()).toBe('task:41');
  expect(document.querySelector('#record-content .task-workspace')).not.toBeNull();

  // Closing a tab selects the last one still open.
  document.querySelector('#record-tabs [data-close="task:41"]').click(); await flush();
  expect(W.opened()).toEqual(['user:12', 'role:crm_photo']);

  // Nothing Triplan ran: every file evaluated or loaded belongs to the core or a generic module.
  expect([...evaluated, ...loaded].filter(name => ownerOf(name) === 'triplan')).toEqual([]);
  expect(window.TriplanNextApp).toBeUndefined();
});

test('the account\'s tab groups come back folded and load a record only on its click (#1677)', async () => {
  const saved = {gteam: {name: 'Équipe', color: 'amber', order: 0, tabs: [{key: 'task:41', name: 'Rappeler Sara'}, {key: 'user:12', name: ''}]}, gother: {name: 'Ailleurs', color: 'blue', order: 1, tabs: [{key: 'absent:3', name: ''}]}};
  await boot({ajaxUrl: '/ajax', nonce: 'n', tabGroups: saved});
  const save = jest.spyOn(window.CrmNextTransport, 'read').mockResolvedValue({}), W = window.CrmNextWorkspace, app = document.querySelector('#app');
  const tab = key => document.querySelector('#record-tabs [data-tab-id="' + key + '"]'), group = () => document.querySelector('#record-tabs .tab-group'), texts = () => [...document.querySelectorAll('#record-tabs .record-tab [data-open-key]')].map(button => button.textContent.trim());
  const patch = async () => { save.mockClear(); await window.CrmNextWorkspacePreferences.flush(); return save.mock.calls.length ? JSON.parse(save.mock.calls[0][1].patch) : null; };

  // The page starts on its list: nothing is loaded, selected or counted as open; a name the page did not get is its kind and number.
  expect(document.querySelectorAll('#record-tabs .tab-group')).toHaveLength(1);
  expect(texts()).toEqual(['Rappeler Sara', 'Utilisateur 12']);
  expect(group().hasAttribute('data-folded')).toBe(true);
  expect([W.opened(), W.selected()]).toEqual([[], null]);
  expect(app.classList.contains('table-view')).toBe(true);
  expect(taskApi.get).not.toHaveBeenCalled(); expect(await patch()).toBeNull();

  // Beside the list without a record chosen, there is nothing to enlarge.
  const enlarge = document.querySelector('[data-action="record-view"]');
  document.querySelector('[data-action="restore-workspace"]').click();
  expect(app.classList.contains('table-view')).toBe(false); expect(enlarge.disabled).toBe(true);
  group().querySelector('[data-group-toggle]').click();
  tab('task:41').querySelector('[data-open-key]').click(); await flush();
  expect([W.opened(), W.selected()]).toEqual([['task:41'], 'task:41']); expect(enlarge.disabled).toBe(false);
  expect(taskApi.get).toHaveBeenCalledTimes(1); expect(usersApi.get).not.toHaveBeenCalled();
  expect(await patch()).toBeNull();

  // Opened from the record on screen: same group. Opened from anywhere else: after the group.
  document.querySelector('#record-content').firstElementChild.dispatchEvent(new Event('pointerdown', {bubbles: true}));
  await W.open('crm_photo', 'role'); await flush();
  document.querySelector('.list-pane').dispatchEvent(new Event('pointerdown', {bubbles: true}));
  await W.open(5, 'note'); await flush();
  expect([...group().querySelectorAll('.record-tab')].map(node => node.dataset.tabId)).toEqual(['task:41', 'role:crm_photo', 'user:12']);
  expect(group().nextElementSibling.dataset.tabId).toBe('5');
  expect(await patch()).toEqual({tabs: {gteam: {name: 'Équipe', color: 'amber', order: 0, tabs: ['task:41', 'role:crm_photo', 'user:12']}}});

  // Closing the current record goes on with its group: the last one loaded, else the closest tab, which loads (#1687).
  tab('role:crm_photo').querySelector('[data-open-key]').click(); await flush();
  tab('role:crm_photo').querySelector('[data-close]').click(); await flush();
  expect(W.selected()).toBe('task:41');
  tab('5').querySelector('[data-close]').click(); tab('task:41').querySelector('[data-close]').click(); await flush();
  expect([W.opened(), W.selected()]).toEqual([['user:12'], 'user:12']); expect(app.classList.contains('table-view')).toBe(false);
  expect(texts()).toEqual(['Sara Test']);

  // « Tout fermer » removes the group from the account; the one this page cannot show stays.
  document.querySelector('.close-all').click(); await flush();
  expect(group()).toBeNull(); expect(await patch()).toEqual({tabs: {gteam: null}});
});

test('a record opens with its companions in one named group; each loads on its own click (#1687)', async () => {
  const together = (name, ...ids) => ({name, tabs: ids.map(id => ({id, name: 'Note ' + id}))});
  const sara = together('Sara et 3 autres', 1, 2, 3, 4), omar = together('Omar et 1 autre', 6, 7);
  window.NotesApi.get = jest.fn(async id => ({id, name: 'Note ' + id, together: id < 5 ? sara : [6, 7].includes(id) ? omar : null}));
  await boot({ajaxUrl: '/ajax', nonce: 'n'});
  const save = jest.spyOn(window.CrmNextTransport, 'read').mockResolvedValue({}), W = window.CrmNextWorkspace, app = document.querySelector('#app');
  const row = () => [...document.querySelector('#record-tabs').children].map(node => node.matches('.tab-group')
    ? {[node.querySelector('.tab-group-name').textContent]: [...node.querySelectorAll('.record-tab')].map(tab => tab.dataset.tabId)} : node.dataset.tabId);
  const tab = id => document.querySelector('#record-tabs [data-tab-id="' + id + '"]'), click = (id, what = '[data-open-key]') => { tab(id).querySelector(what).click(); return flush(); };
  const from = selector => document.querySelector(selector).dispatchEvent(new Event('pointerdown', {bubbles: true}));
  const asked = () => window.NotesApi.get.mock.calls.map(([id]) => id);
  const patch = async () => { save.mockClear(); await window.CrmNextWorkspacePreferences.flush(); return save.mock.calls.length ? JSON.parse(save.mock.calls[0][1].patch) : null; };

  // A companion opened from the list: the whole group, in its order, the clicked record on screen, nothing else loaded or saved.
  await W.open(5); await W.open(2); await flush();
  expect(row()).toEqual(['5', {'Sara et 3 autres': ['1', '2', '3', '4']}]);
  expect([W.selected(), W.opened(), asked()]).toEqual([2, [5, 2], [5, 2]]); expect(document.querySelector('#record-name').textContent).toBe('Note 2');
  expect(tab(3).textContent).toContain('Note 3'); expect(await patch()).toBeNull();
  await click(3); expect([W.selected(), asked()]).toEqual([3, [5, 2, 3]]); expect(row()).toHaveLength(2);

  // Opened from there: a record on its own joins; one with companions gets its own group.
  from('#record-content > *'); await W.open(8); await flush();
  from('#record-content > *'); await W.open(7); await flush();
  expect(row()).toEqual(['5', {'Sara et 3 autres': ['1', '2', '3', '8', '4']}, {'Omar et 1 autre': ['6', '7']}]); expect(await patch()).toBeNull();

  // Closing goes through the group, then to the other open records. A companion opened again comes back to it, last, even folded.
  await click(7, '[data-close]'); expect([W.selected(), asked().at(-1)]).toEqual([6, 6]);
  await click(6, '[data-close]'); expect(W.selected()).toBe(8); await click(3, '[data-close]');
  document.querySelector('[data-group-toggle]').click(); from('.list-pane'); await W.open(3); await flush();
  expect(row()).toEqual(['5', {'Sara et 3 autres': ['1', '2', '8', '4', '3']}]); expect(tab(3).hidden).toBe(false); expect(await patch()).toBeNull();

  // Renamed, it is the person's own: saved with its tabs.
  const matches = HTMLElement.prototype.matches;
  jest.spyOn(HTMLElement.prototype, 'matches').mockImplementation(function (selector) { return selector === ':popover-open' ? Boolean(this.__open) : matches.call(this, selector); });
  HTMLElement.prototype.showPopover = function () { this.__open = true; }; HTMLElement.prototype.hidePopover = function () { this.__open = false; };
  document.querySelector('[data-group-menu]').click();
  const name = document.querySelector('#tab-group-menu input'); name.value = 'Famille Sara'; name.dispatchEvent(new Event('input', {bubbles: true}));
  expect(Object.values((await patch()).tabs)).toEqual([{name: 'Famille Sara', color: 'violet', order: 0, tabs: ['1', '2', '8', '4', '3']}]);
  document.querySelector('#tab-group-menu [data-group-choice="close"]').click(); await flush();
  expect([row(), W.selected()]).toEqual([['5'], 5]); expect(app.classList.contains('table-view')).toBe(false);
  expect(Object.values((await patch()).tabs)).toEqual([null]);
});

test('on a phone, without tabs, a record opens alone (#1687)', async () => {
  window.matchMedia = query => ({matches: query.includes('max-width: 767px'), addEventListener: () => {}, removeEventListener: () => {}});
  window.NotesApi.get = jest.fn(async id => ({id, name: 'Note ' + id, together: {name: 'Sara et 1 autre', tabs: [{id: 1, name: 'Note 1'}, {id: 2, name: 'Note 2'}]}}));
  await boot(); await window.CrmNextWorkspace.open(1); await flush();
  expect(window.CrmNextWorkspace.selected()).toBe(1); expect(document.querySelectorAll('#record-tabs .record-tab')).toHaveLength(1); expect(document.querySelector('.tab-group')).toBeNull();
});

test('the account keeps the menu as it was left: open submenus and the minimized state (#1535)', async () => {
  const link = page => ({type: 'url', title: page, page, href: 'http://localhost/CRM/' + page, icon: ''});
  const group = (id, title, children) => ({type: 'submenu', id, title, icon: '', children});
  const navigation = {desktop: [group('team', 'Équipe', [link('notes'), group('team-more', 'Plus', [link('users')])]), group('docs', 'Docs', [link('docs')]),
    // Merged menus may repeat an id, and an application may give none.
    group('docs', 'Guides', [link('guides')]), group(undefined, 'Sans identifiant', [link('other')])]};
  const settle = async () => { await new Promise(resolve => setTimeout(resolve, 20)); await flush(); };
  await boot({navigation, ajaxUrl: '/ajax', nonce: 'n', workspaceSections: {navigation: {minimized: true, 'open.team': true, 'open.docs~': true}}});
  const save = jest.spyOn(window.CrmNextTransport, 'read').mockResolvedValue({});
  const groups = () => [...document.querySelectorAll('.expanded-nav details')];
  const app = document.querySelector('#app'), rail = document.querySelector('#rail-menu'), P = window.CrmNextWorkspacePreferences;

  expect(groups().map(node => [node.querySelector('summary').textContent.trim(), node.open])).toEqual([['Équipe', true], ['Plus', false], ['Docs', false], ['Guides', true], ['Sans identifiant', false]]);
  expect(app.classList.contains('nav-collapsed')).toBe(true);
  expect(document.querySelector('.rail-nav').hidden).toBe(false);
  // Drawing the saved state saves nothing.
  await settle(); await P.flush();
  expect(save).not.toHaveBeenCalled();

  // In the minimized menu, a submenu opened in the panel opens in the menu too.
  document.querySelector('[data-rail="0"]').click();
  rail.querySelector('details').open = true; await settle();
  expect(groups()[1].open).toBe(true);

  window.CrmNextShell.toggleNav();
  groups()[3].open = false; groups()[4].open = true; await settle(); await P.flush();
  expect(app.classList.contains('nav-collapsed')).toBe(false);
  expect(save).toHaveBeenCalledTimes(1);
  expect(save.mock.calls[0][0]).toBe('triplan_next_workspace_preferences');
  expect(JSON.parse(save.mock.calls[0][1].patch)).toEqual({navigation: {'open.team-more': true, minimized: false, 'open.docs~': false}});

  // A long menu shows the current page's link; a link already in view does not move it.
  const nav = document.querySelector('.expanded-nav'), current = nav.querySelector('[aria-current="page"]');
  nav.getBoundingClientRect = () => ({top: 0, bottom: 100, height: 100});
  current.getBoundingClientRect = () => ({top: 300, bottom: 330, height: 30});
  window.CrmNextShell.revealActive();
  expect(nav.scrollTop).toBe(265);
  current.getBoundingClientRect = () => ({top: 35, bottom: 65, height: 30});
  window.CrmNextShell.revealActive();
  expect(nav.scrollTop).toBe(265);
});

test('the page itself minimizes the menu before the first paint, on a wide screen only (#1535)', () => {
  const inline = shell.match(/id="app"[^>]*>\s*<script>([^]*?)<\/script>\s*<aside class="sidebar"/)[1], minimized = () => document.querySelector('#app').classList.contains('nav-collapsed');
  window.CrmNextConfig = {workspaceSections: []};
  window.eval(inline); expect(minimized()).toBe(false);
  window.CrmNextConfig = {workspaceSections: {navigation: {minimized: true}}};
  window.matchMedia = () => ({matches: true}); window.eval(inline); expect(minimized()).toBe(false);
  window.matchMedia = () => ({matches: false}); window.eval(inline); expect(minimized()).toBe(true);
});

test('the menu shows once drawn, even when the page then fails to open (#1535)', () => {
  document.head.insertAdjacentHTML('beforeend', shell.match(/<style>[^]*?<\/style>/)[0]);
  const menu = document.querySelector('.expanded-nav'), visibility = () => getComputedStyle(menu).visibility;
  expect(visibility()).toBe('hidden');
  window.CrmNextConfig = {user: {id: 9, name: 'Agent', initials: 'A'}, baseUrl: 'http://localhost/CRM/', allowedPages: ['broken'], route: {page: 'broken', query: {}, title: 'Page'}, creationTypes: {},
    navigation: {desktop: [{type: 'submenu', id: 'tools', title: 'Outils', children: [{type: 'url', page: 'notes', title: 'Notes', href: 'http://localhost/CRM/notes'}]}]}};
  CORE_SCRIPTS.forEach(evaluate);
  window.CrmNextHost.page('broken', {match: () => true, mount() { throw Error('Page en panne'); }});
  expect(() => window.CrmNextHost.start()).toThrow('Page en panne');
  expect(menu.textContent).toContain('Notes');
  expect(visibility()).toBe('visible');
  document.head.querySelectorAll('style').forEach(node => node.remove());
});

test('the calendar module mounts « Agenda » full width from its own files (#1116)', async () => {
  window.CrmNextConfig = {user: {id: 9, name: 'Agent', initials: 'A'}, baseUrl: 'http://localhost/CRM/', allowedPages: ['agenda'], route: {page: 'agenda', query: {}, title: 'Agenda'}, navigation: {desktop: []}, creationTypes: {}};
  const controller = {ready: Promise.resolve(), dirty: jest.fn(() => true), heartbeat: jest.fn(), destroy: jest.fn()};
  const append = document.head.append;
  document.head.append = node => { append.call(document.head, node); if (node.tagName === 'SCRIPT' && node.src.endsWith('/calendar-page.js')) window.CrmNextCalendar = {mount: jest.fn(() => controller)}; };
  CORE_SCRIPTS.forEach(evaluate);
  MODULE_ENTRIES.forEach(evaluate);
  window.CrmNextHost.kind('note', {default: true, icon: 'note-sticky', label: 'note', load: id => window.NotesApi.get(Number(id)), render: note => '<h2 id="record-name">' + note.name + '</h2>'});
  window.CrmNextHost.start();
  await flush();
  const page = document.querySelector('#dashboards-page');
  expect(page.hidden).toBe(false);
  expect(page.getAttribute('aria-label')).toBe('Agenda');
  expect(document.querySelector('#split-layout').hidden).toBe(true);
  expect(loaded).toEqual(['calendar-data.js', 'calendar-page.js']);
  expect([...document.head.querySelectorAll('link')].map(link => new URL(link.getAttribute('href'), 'http://localhost/').pathname.slice(1))).toContain('calendar-page.css');
  expect(window.CrmNextCalendar.mount).toHaveBeenCalledWith(page, expect.objectContaining({notify: expect.any(Function), modal: expect.any(Function), script: expect.any(Function)}));
  // An open event form holds the page: leaving it asks first.
  const leave = new Event('beforeunload', {cancelable: true}); window.dispatchEvent(leave);
  expect(leave.defaultPrevented).toBe(true); expect(controller.dirty).toHaveBeenCalled();
  expect([...evaluated, ...loaded].map(ownerOf).filter(owner => owner === 'triplan')).toEqual([]);
  expect(loaded.map(ownerOf)).toEqual(['calendar', 'calendar']);
  delete window.CrmNextCalendar;
});

test('the contacts module lists its own contacts and opens one with its blocks, from its own files (#1117)', async () => {
  window.CrmNextConfig = {user: {id: 9, name: 'Agent', initials: 'A'}, baseUrl: 'http://localhost/CRM/', allowedPages: ['contacts'], route: {page: 'contacts', query: {}, title: 'Contacts'},
    navigation: {desktop: []}, creationTypes: {}, phoneCountries: [{code: '+33', country: 'France'}]};
  const row = {id: 60001, first_name: 'Amina', last_name: 'Test', gender: 'F', birthday: '', city: 'Lyon', address: '', notes: 'Rappeler', status: 'new', status_label: 'Nouveau', trashed: false,
    created: '2026-12-01', contact_phones: [], contact_emails: [{id: 'e1', label: '', email: 'amina@example.test', primary: true}], channels_version: 'v1', email: 'amina@example.test', phone: '', country_code: ''};
  const page = {mount: jest.fn(), activate: jest.fn(async () => {}), selected: jest.fn(), reload: jest.fn(async () => {}), search: jest.fn(async () => [])};
  const config = jest.fn(async () => ({statuses: [{value: 'new', label: 'Nouveau', color: '#586a78'}], canCreate: true}));
  const contact = jest.fn(async id => window.CrmNextContactData.model({...row, id}, {[id]: 1}));
  const presence = jest.fn(async (operation, {object_id: id}) => {
    const lease = {id, owned: true, revision: 1, expires_in: 60};
    return operation === 'poll' ? {records: {60001: lease}} : {record: lease};
  });
  const updateContact = jest.fn(async (current, patch) => ({...current, ...patch, name: patch.firstName + ' Test'}));
  const append = document.head.append;
  document.head.append = node => {
    append.call(document.head, node);
    if (node.tagName !== 'SCRIPT') return;
    const name = new URL(node.src).pathname.slice(1);
    if (name === 'contact-data.js') { evaluate(name); Object.assign(window.CrmNextContactData, {config, contact, presence, updateContact}); }
    else if (name === 'contacts-page.js') window.CrmNextContactsPage = page;
    else if (name === 'contact-record.js' || name === 'contact-channels.js') evaluate(name);
  };
  CORE_SCRIPTS.forEach(evaluate);
  MODULE_ENTRIES.forEach(evaluate);
  window.CrmNextHost.kind('note', {default: true, icon: 'note-sticky', label: 'note', load: id => window.NotesApi.get(Number(id)), render: note => '<h2 id="record-name">' + note.name + '</h2>'});
  window.CrmNextHost.start();
  await flush();
  expect(document.querySelector('#contacts-page').hidden).toBe(false);
  expect(loaded).toEqual(['contact-data.js', 'contact-channels.js', 'contact-record.js', 'contacts-page.js']);
  expect(loaded.map(ownerOf)).toEqual(['contacts', 'contacts', 'contacts', 'contacts']);
  expect([...document.head.querySelectorAll('link')].map(link => new URL(link.getAttribute('href'), 'http://localhost/').pathname.slice(1))).toEqual(expect.arrayContaining(['contacts.css', 'contact-channels.css']));
  expect(page.mount).toHaveBeenCalledWith(expect.objectContaining({open: expect.any(Function), modal: expect.any(Function), notice: expect.any(Function)}));
  expect(page.activate).toHaveBeenCalled();
  // Without the application's description (hook contactsPage), the list is the module's own.
  const spec = window.CrmNextHooks.get('contactsPage');
  expect([spec.noun, spec.key, spec.statusField, spec.statuses, spec.export]).toEqual(['contact', 'crm-next-contacts', 'status', [['new', 'Nouveau', '#586a78']], false]);
  const column = (name, title, extra = {}) => ({name, title, ...extra}), text = column;
  expect(spec.columns({column, text, status: {name: 'status'}, name: {name: 'full_name'}, city: {name: 'city'}}).map(col => col.name)).toEqual(['status', 'id', 'full_name', 'phone', 'email', 'city', 'created']);
  expect(spec.canCreate()).toBe(true);

  // A name in the list (data-contact) opens its record.
  const link = document.createElement('button');
  link.type = 'button'; link.dataset.contact = '60001'; document.querySelector('#contacts-page').append(link);
  link.click(); await flush();
  expect(contact).toHaveBeenCalledWith(60001);
  expect(document.querySelector('#record-name').textContent).toBe('Amina Test');
  expect(document.querySelector('#record-content [data-contact-identity] h3').textContent).toBe('Identité');
  expect(document.querySelector('#record-content [data-contact-channels] h3').textContent).toBe('Contact');
  expect(document.querySelector('#record-content [data-contact-notes] .crm-contact-notes').textContent).toBe('Rappeler');
  // A saved block repaints the heading at once, with no other click (#1727).
  const identity = selector => document.querySelector('#record-content [data-contact-identity] ' + selector);
  identity('[data-block-edit]').click();
  const first = identity('[name=firstName]'); first.value = 'Nadia'; first.dispatchEvent(new Event('input', {bubbles: true}));
  identity('[data-block-edit]').click(); await flush();
  expect(updateContact).toHaveBeenCalledTimes(1);
  expect(document.querySelector('#record-name').textContent).toBe('Nadia Test');
  expect([...evaluated, ...loaded].map(ownerOf).filter(owner => owner === 'triplan')).toEqual([]);
  ['CrmNextContactData', 'CrmNextContactRecord', 'CrmNextContactChannels', 'CrmNextContactsPage'].forEach(name => delete window[name]);
  window.CrmNextHooks.provide('contactsPage', undefined);
});

test('an application part fills a record before the shared pickers and can stop a full save (#1187)', async () => {
  await boot();
  const W = window.CrmNextWorkspace, order = [];
  let allow = false;
  const session = {readOnly: false, busy: false, state: 'editing', conflicts: [], options: {}, dirty: () => true, load: async () => {}, release: async () => {},
    save: jest.fn(async () => ({id: 5, name: 'Mémo 5'})), saveFields: jest.fn(async () => ({id: 5, name: 'Mémo 5'}))};
  window.CrmNextEditor = {create: (kind, record) => Object.assign(session, {kind, draft: record, record})};
  window.CrmNextHost.kind('memo', {icon: 'note-sticky', label: 'mémo', editor: () => ({}), load: id => ({id: Number(id), name: 'Mémo ' + id}),
    render: memo => '<header class="identity-top"><h2 id="record-name">' + memo.name + '</h2></header><select data-memo-choice><option value="a">A</option><option value="b">B</option></select>'});
  const enhance = window.CrmNextControls.enhance;
  jest.spyOn(window.CrmNextControls, 'enhance').mockImplementation(root => { order.push('controls:' + root.querySelector('[data-memo-choice]')?.value); return enhance(root); });
  W.extend({
    prepare(content, record, kind) { const choice = content.querySelector('[data-memo-choice]'); if (choice) { choice.value = 'b'; order.push('prepare:' + kind); } },
    validate: (key, editor, fields) => { order.push('validate:' + key + ':' + (fields || 'all')); return allow; },
  });
  await W.open(5, 'memo'); await flush();
  expect(order.slice(0, 2)).toEqual(['prepare:memo', 'controls:b']);

  order.length = 0;
  await W.save();
  expect(order).toEqual(['validate:memo:5:all']);
  expect(session.save).not.toHaveBeenCalled();
  allow = true;
  await W.save(); await flush();
  expect(session.save).toHaveBeenCalledTimes(1);
});

test('a press keeps its button through a held update: the record redraws after the click (#1516)', async () => {
  window.CrmNextConfig = {user: {id: 9, name: 'Agent', initials: 'A'}, baseUrl: 'http://localhost/CRM/', allowedPages: ['notes'], route: {page: 'notes', query: {}, title: 'Notes'}, navigation: {desktop: []}, creationTypes: {}};
  CORE_SCRIPTS.forEach(evaluate);
  MODULE_ENTRIES.forEach(evaluate);
  const host = window.CrmNextHost, W = window.CrmNextWorkspace, confirm = jest.fn();
  let renders = 0;
  host.kind('note', {default: true, icon: 'note-sticky', label: 'note', load: id => window.NotesApi.get(Number(id)),
    render: note => { renders++; return '<h2 id="record-name">' + note.name + '</h2><input id="note-field"><button type="button" data-action="note-ok">OK</button>'; }});
  host.page('notes', {match: () => true, list: 'notes', mount: () => { W.region('notes', 'notes-page').hidden = false; }});
  W.extend({actions: {'note-ok': confirm}});
  host.start(); await flush();
  await W.open(7); await flush();
  const pointer = (target, type) => target.dispatchEvent(new Event(type, {bubbles: true}));
  const field = () => document.querySelector('#note-field'), button = () => document.querySelector('[data-action="note-ok"]');
  const press = async target => {
    // The browser's order for a mouse press on a button while a record field has focus: the field blurs at the press.
    pointer(target, 'pointerdown'); field().blur(); field().dispatchEvent(new FocusEvent('focusout', {bubbles: true})); await flush();
  };

  // An update arrives while the field has focus: the record holds it.
  field().focus(); W.defer(); const before = renders, pressed = button();
  await press(pressed);
  // The blur at the press must not redraw the record under the pointer.
  expect(pressed.isConnected).toBe(true); expect(renders).toBe(before); expect(W.pending()).toBe(true);
  pointer(pressed, 'pointerup'); pressed.click();
  expect(confirm).toHaveBeenCalledTimes(1);
  // The held update shows once the click is through.
  await new Promise(resolve => setTimeout(resolve, 0)); await flush();
  expect(W.pending()).toBe(false); expect(renders).toBe(before + 1); expect(pressed.isConnected).toBe(false);

  // A press that ends without a click (scrolled away: pointercancel) releases the held update too.
  field().focus(); W.defer();
  await press(button()); expect(W.pending()).toBe(true);
  pointer(button(), 'pointercancel'); await new Promise(resolve => setTimeout(resolve, 0)); await flush();
  expect(W.pending()).toBe(false); expect(renders).toBe(before + 2);

  // A tap: pointerup comes first, then the field blurs with the compatibility mousedown, then the click.
  field().focus(); W.defer();
  pointer(button(), 'pointerdown'); pointer(button(), 'pointerup');
  field().blur(); field().dispatchEvent(new FocusEvent('focusout', {bubbles: true})); await flush();
  const tapped = button(); expect(tapped.isConnected).toBe(true); expect(W.pending()).toBe(true);
  tapped.click(); expect(confirm).toHaveBeenCalledTimes(2);
  await new Promise(resolve => setTimeout(resolve, 0)); await flush();
  expect(W.pending()).toBe(false); expect(renders).toBe(before + 3);

  // A context menu or the window losing focus ends a press; a secondary button never starts one.
  for (const end of [() => pointer(button(), 'contextmenu'), () => window.dispatchEvent(new Event('blur'))]) {
    field().focus(); W.defer(); await press(button()); expect(W.pending()).toBe(true);
    end(); await new Promise(resolve => setTimeout(resolve, 0)); await flush(); expect(W.pending()).toBe(false);
  }
  field().focus(); W.defer();
  button().dispatchEvent(Object.assign(new Event('pointerdown', {bubbles: true}), {button: 2}));
  field().blur(); field().dispatchEvent(new FocusEvent('focusout', {bubbles: true})); await flush();
  expect(W.pending()).toBe(false);
  const rendered = renders;

  // A release with no click (a press dragged away) gives the update back after 1 s; a press with no release, after 10 s.
  jest.useFakeTimers({doNotFake: ['queueMicrotask', 'nextTick']});
  try {
    field().focus(); W.defer(); await press(button());
    pointer(button(), 'pointerup'); jest.advanceTimersByTime(999); await flush(); expect(W.pending()).toBe(true);
    jest.advanceTimersByTime(1); await flush(); expect(W.pending()).toBe(false); expect(renders).toBe(rendered + 1);
    field().focus(); W.defer(); pointer(button(), 'pointerdown'); field().blur(); field().dispatchEvent(new FocusEvent('focusout', {bubbles: true})); await flush();
    jest.advanceTimersByTime(9999); await flush(); expect(W.pending()).toBe(true);
    jest.advanceTimersByTime(1); await flush(); expect(W.pending()).toBe(false); expect(renders).toBe(rendered + 2);
  } finally { jest.useRealTimers(); }
});

test('the default kind opens bare ids; an unknown page lands on the pending page', async () => {
  window.CrmNextConfig = {user: {id: 9, name: 'Agent', initials: 'A'}, baseUrl: 'http://localhost/CRM/', allowedPages: [], route: {page: 'later', query: {}, title: 'Plus tard'}, navigation: {desktop: []}, creationTypes: {}};
  CORE_SCRIPTS.forEach(evaluate);
  MODULE_ENTRIES.forEach(evaluate);
  window.CrmNextHost.kind('note', {default: true, icon: 'note-sticky', label: 'note', load: id => window.NotesApi.get(Number(id)), render: note => '<h2 id="record-name">' + note.name + '</h2>'});
  expect(window.CrmNextHost.start()).toBeNull();
  await flush();
  expect(document.querySelector('#dashboards-page').hidden).toBe(false);
  expect(document.querySelector('#dashboards-page').textContent).toContain('Ce module sera raccordé');
  await window.CrmNextWorkspace.open(7); await flush();
  expect(window.CrmNextWorkspace.opened()).toEqual([7]);
  expect(document.querySelector('#record-name').textContent).toBe('Note 7');
});

test.each(['tasks', 'task-types', 'users', 'profile', 'dashboard', 'agenda', 'contacts', 'menu-builder'])('« Réessayer » loads « %s » again, once, without the message of an action nobody registered (#1625)', async page => {
  offline = true;
  await boot({allowedPages: [page], route: {page, query: {}, title: page}, dashboards: {pages: [{key: 'main', page: 'dashboard'}]}});
  const button = document.querySelector('[data-action^="retry-"]'), toast = document.querySelector('#toast'), first = loaded.length;
  expect(first).toBeGreaterThan(0);
  button.click(); await flush();
  expect(loaded.slice(first)).toEqual(loaded.slice(0, first));
  expect(toast.textContent).toBe('');

  // An action nobody registered still says so; a registered one runs once, with its button and the open record.
  const own = document.createElement('button'); own.dataset.action = 'application-action'; document.querySelector('main').append(own);
  own.click(); expect(toast.textContent).toContain('Action en cours de raccordement');
  toast.textContent = '';
  const handler = jest.fn(); window.CrmNextWorkspace.extend({actions: {'application-action': handler}});
  own.click(); expect(handler.mock.calls).toEqual([[own, undefined]]); expect(toast.textContent).toBe('');
});
