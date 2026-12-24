/**
 * The users page's host (user-host.js) on the core shell and its core scripts (#1388): the titles, the labels and the
 * address follow the tab shown (« Utilisateurs » or « Rôles »), and a closed record leaves the address (the shared
 * workspace's rule, crm-next-record-address.test.js). The page itself (users-page.js) is a stub that reports its tab; crm-next-users-page.test.js covers the switch.
 */
const fs = require('fs');
const path = require('path');

const BUNDLE = path.resolve(__dirname, '../../assets/crm-next');
const read = name => fs.readFileSync(path.join(BUNDLE, name), 'utf8');
const flush = async () => { for (let i = 0; i < 100; i++) await Promise.resolve(); };
const shell = read('shell.html');
const CORE_SCRIPTS = [...shell.matchAll(/<script defer src="([^"]+)"/g)].map(match => match[1]);
const BRAND = 'CRM · Test';
let listeners, adapter, usersPage;

beforeEach(() => {
  listeners = []; adapter = null; sessionStorage.clear();
  document.body.innerHTML = shell.split('<body>')[1].split('</body>')[0]; document.title = BRAND;
  [document, window].forEach(target => { const add = target.addEventListener.bind(target); jest.spyOn(target, 'addEventListener').mockImplementation((type, callback, options) => { listeners.push([target, type, callback, options]); add(type, callback, options); }); });
  window.matchMedia = () => ({matches: false, addEventListener: () => {}, removeEventListener: () => {}});
  window.ResizeObserver = class { observe() {} disconnect() {} };
  window.crypto.randomUUID = () => 'user-host-key';
  for (const name of ['CrmNextUserData', 'CrmNextUsers', 'CrmNextUsersPage', 'CrmNextWorkspace']) delete window[name];
  usersPage = {mount: jest.fn(value => { adapter = value; }), activate: jest.fn(async () => true), selected: jest.fn(), hasPending: () => false, reload: jest.fn(async () => true)};
  const append = document.head.append.bind(document.head);
  jest.spyOn(document.head, 'append').mockImplementation(node => {
    append(node); if (node.tagName !== 'SCRIPT') return;
    const name = new URL(node.getAttribute('src'), 'http://localhost/').pathname.split('/').pop();
    if (name === 'user-data.js') window.CrmNextUserData = {context: jest.fn(async () => ({roles: {}, statuses: {}})), get: jest.fn(async (kind, id) => ({id, kind, name: kind + ' ' + id, version: 'v1'}))};
    else if (name === 'users.js') window.CrmNextUsers = {render: record => '<h2 id="record-name">' + record.name + '</h2><div class="user-workspace"></div>', mount: () => ({hasDraft: () => false, destroy: () => {}}), actions: () => []};
    else if (name === 'users-page.js') window.CrmNextUsersPage = usersPage;
    node.onload();
  });
});

afterEach(() => {
  window.CrmNextHooks.provide('usersDirectory', undefined);
  window.CrmNextTabs?.destroy?.();
  listeners.forEach(([target, type, callback, options]) => target.removeEventListener(type, callback, options));
  jest.restoreAllMocks(); document.head.querySelectorAll('script,link').forEach(node => node.remove()); document.body.replaceChildren();
  history.replaceState(null, '', '/'); document.title = '';
});

async function boot(address, title, prepare) {
  history.replaceState(null, '', address);
  const url = new URL(location.href), page = url.pathname.split('/').pop();
  window.CrmNextConfig = {user: {id: 9, name: 'Agent', initials: 'A'}, environment: 'Test', baseUrl: 'http://localhost/CRM/', allowedPages: [page],
    route: {page, query: Object.fromEntries(url.searchParams), title}, navigation: {desktop: []}, creationTypes: {}};
  [...CORE_SCRIPTS, 'user-host.js'].forEach(name => window.eval(read(name)));
  prepare?.(); window.CrmNextHost.start(); await flush();
}
const address = () => location.pathname + location.search;
const skip = () => document.querySelector('.skip-link');
const shown = () => ({title: document.querySelector('.page-title').textContent, browser: document.title, list: document.querySelector('.list-pane').getAttribute('aria-label'),
  handle: document.querySelector('#pane-resizer').getAttribute('aria-label'), skip: skip().textContent});
const USERS = {title: 'Utilisateurs', browser: 'Utilisateurs — ' + BRAND, list: 'Liste des utilisateurs', handle: 'Largeur de la liste des utilisateurs', skip: 'Aller aux utilisateurs'};
const ROLES = {title: 'Rôles', browser: 'Rôles — ' + BRAND, list: 'Liste des rôles', handle: 'Largeur de la liste des rôles', skip: 'Aller aux rôles'};
const close = async key => { document.querySelector('#record-tabs [data-close="' + key + '"]').click(); await flush(); };

test.each([
  ['/CRM/users', 'user', USERS], ['/CRM/users?tab=roles', 'role', ROLES], ['/CRM/roles', 'role', ROLES],
])('%s opens with the titles and labels of its tab, and keeps its address', async (start, mode, expected) => {
  await boot(start, 'Titre du menu');
  expect(usersPage.activate).toHaveBeenCalledWith(mode);
  expect(shown()).toEqual(expected);
  expect(address()).toBe(start);
});

test('on the users route, the Rôles tab is ?tab=roles: a project may not serve a roles route', async () => {
  await boot('/CRM/users?user_id=12', 'Utilisateurs');
  const entries = history.length;
  adapter.onMode('role');
  expect(shown()).toEqual(ROLES); expect(address()).toBe('/CRM/users?user_id=12&tab=roles');
  adapter.onMode('user');
  expect(shown()).toEqual(USERS); expect(address()).toBe('/CRM/users?user_id=12');
  expect(history.length).toBe(entries);
});

test('on the roles route, « Utilisateurs » is the users address and « Rôles » comes back to the roles one', async () => {
  await boot('/CRM/roles', 'Rôles');
  adapter.onMode('user');
  expect(shown()).toEqual(USERS); expect(address()).toBe('/CRM/users');
  adapter.onMode('role');
  expect(shown()).toEqual(ROLES); expect(address()).toBe('/CRM/roles');
});

test('the skip link stays on the current address, whatever the page\'s <base>', async () => {
  document.head.insertAdjacentHTML('beforeend', '<base href="http://localhost/assets/crm-next/">');
  await boot('/CRM/users?user_id=12', 'Utilisateurs');
  expect(skip().href).toBe('http://localhost/CRM/users?user_id=12#users-page');
  adapter.onMode('role');
  expect(skip().href).toBe('http://localhost/CRM/users?user_id=12&tab=roles#users-page');
  await close('user:12');
  expect(skip().href).toBe('http://localhost/CRM/users?tab=roles#users-page');
  document.head.querySelector('base').remove();
});

test.each([['/CRM/users?user_id=12&locale=en', 'user:12', '/CRM/users?locale=en'], ['/CRM/roles?role_id=crm_photo', 'role:crm_photo', '/CRM/roles'],
  // The form an application without a roles page uses.
  ['/CRM/users?tab=roles&role_id=crm_photo', 'role:crm_photo', '/CRM/users?tab=roles']])('%s: closing the record takes it out of the address', async (start, key, left) => {
  await boot(start, 'Titre');
  expect(window.CrmNextWorkspace.opened()).toEqual([key]);
  // Another record closed first leaves the address alone.
  await window.CrmNextWorkspace.open(77, 'user'); await close('user:77');
  expect(address()).toBe(start);
  await close(key);
  expect(window.CrmNextWorkspace.opened()).toEqual([]); expect(address()).toBe(left);
});

test('a created role gets « Autres actions » as soon as its save ends, with no other click (#1727)', async () => {
  await boot('/CRM/roles', 'Rôles');
  let options, busy = false;
  Object.assign(window.CrmNextUsers, {render: record => '<div class="user-workspace"></div><div class="identity-top"><h2 id="record-name">' + record.name + '</h2><div class="identity-actions"></div></div>',
    mount: (node, record, given) => { options = given; return {busy: () => busy, hasDraft: () => false, destroy: () => !busy}; }});
  const menu = () => document.querySelector('#record-content [data-context-header]');
  await window.CrmNextWorkspace.open('new', 'role'); await flush();
  expect(menu()).toBeNull();
  // users.js reports the saved role while it is still busy, then that it is free.
  busy = true; await options.onSaved({id: 'crm_photo', kind: 'role', name: 'Photo', version: 'v2'}); await flush();
  expect(window.CrmNextWorkspace.opened()).toEqual(['role:crm_photo']);
  busy = false; options.onChange(); await flush();
  expect(document.querySelector('#record-name').textContent).toBe('Photo');
  expect(menu()).not.toBeNull();
});

test('a directory keeps its own title and labels; its closed record leaves the address too', async () => {
  const source = {context: async () => ({}), get: async (kind, id) => ({id, kind, name: 'Guide', version: 'v1'})};
  await boot('/CRM/guides?user_id=12&role_id=crm_photo', 'Guides', () => window.CrmNextHooks.provide('usersDirectory', {page: 'guides', list: 'guides', skip: 'Aller aux guides', data: async () => source}));
  expect(shown()).toEqual({title: 'Guides', browser: BRAND, list: 'Liste des guides', handle: 'Largeur de la liste des guides', skip: 'Aller aux guides'});
  await close('user:12');
  // A directory has no roles: role_id opens nothing there, so it stays like any other parameter (#1713).
  expect(address()).toBe('/CRM/guides?role_id=crm_photo');
});

test('another page keeps a user_id of its own when a user closes there', async () => {
  await boot('/CRM/notes?user_id=12', 'Notes', () => window.CrmNextHost.page('notes', {match: () => true, list: 'notes', mount: () => { window.CrmNextLayout.prepare('notes', {}); }}));
  await window.CrmNextWorkspace.open(12, 'user'); await flush(); await close('user:12');
  expect(address()).toBe('/CRM/notes?user_id=12'); expect(document.title).toBe(BRAND);
});
