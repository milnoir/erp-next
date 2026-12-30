/**
 * Every Triplan address that opens a record (#1713): once that record closes, a reload opens nothing and shows the same
 * list. The rule itself is the shared workspace's (crm-next-record-address.test.js); this suite checks what each page
 * says of its address. No module loads here: the records are stand-ins.
 */
const fs = require('fs');
const path = require('path');
const { APP_ENTRY, loadApp } = require('./helpers/crm-next-entry');

const read = name => fs.readFileSync(path.resolve(__dirname, '../../assets/crm-next', name), 'utf8');
const flush = async () => { for (let i = 0; i < 200; i++) await Promise.resolve(); };
let listeners;

beforeEach(() => {
  listeners = []; sessionStorage.clear();
  document.body.innerHTML = read('index.html').split('<body>')[1].split('</body>')[0];
  [document, window].forEach(target => { const add = target.addEventListener.bind(target); jest.spyOn(target, 'addEventListener').mockImplementation((type, callback, options) => { listeners.push([target, type, callback, options]); add(type, callback, options); }); });
  window.matchMedia = () => ({matches: false, addEventListener: () => {}, removeEventListener: () => {}});
  window.ResizeObserver = class { observe() {} disconnect() {} }; window.crypto.randomUUID = () => 'address-session';
  window.TriplanNextData = {statuses: {}, payments: {}, lead: jest.fn(async () => { throw Error('Hors ligne'); }), contact: jest.fn(async () => { throw Error('Hors ligne'); }), counts: async () => ({}), list: jest.fn(async () => ({rows: [], total: 0, filtered: 0})), presence: jest.fn(async () => ({records: {}}))};
  window.CrmCreate = {configure: jest.fn(), open: jest.fn()}; window.TriplanNextActions = {request: jest.fn()};
  window.PrototypeControls = {enhance: jest.fn(), release: jest.fn()}; window.TriplanPipelineDropdown = {set: jest.fn()}; window.TriplanContactPhone = {render: jest.fn(), validate: () => true};
  window.PrototypeRecordActions = {enhance: jest.fn()};
  window.PrototypeLayout = {prepare: jest.fn(), workspaceState: jest.fn(), setPage: jest.fn(), refresh: jest.fn(), swap: jest.fn()};
  window.PrototypeWorkspace = {setProvider: jest.fn(async () => {}), reload: jest.fn(async () => {}), update: jest.fn(), selected: jest.fn(), filters: jest.fn()};
  window.TriplanUiMotion = {enabled: () => false, animate: jest.fn(), layout: (_nodes, change) => change()};
  window.TriplanRowContextMenu = {configure: jest.fn(), open: jest.fn()};
  const append = document.head.append.bind(document.head);
  jest.spyOn(document.head, 'append').mockImplementation(node => { append(node); if (node.tagName === 'SCRIPT') queueMicrotask(() => node.onerror()); });
});

afterEach(() => {
  window.CrmNextHooks.provide('usersDirectory', undefined); window.PrototypeTabs?.destroy?.();
  listeners.forEach(([target, type, callback, options]) => target.removeEventListener(type, callback, options));
  jest.restoreAllMocks(); history.replaceState(null, '', '/');
  document.head.querySelectorAll('script,link').forEach(node => node.remove()); document.body.replaceChildren();
});

/** The page as the server gives it: `resolved` holds what it read from the record (the lead's list, the contact's type). */
async function boot(address, {pipeline = 'groupTrip', segment} = {}) {
  history.replaceState(null, '', '/CRM/' + address);
  const page = location.pathname.split('/').pop(), query = Object.fromEntries(new URL(location.href).searchParams);
  window.TriplanNextConfig = {user: {id: 9, name: 'Agent', initials: 'A'}, canManageRecords: true, allowedPages: ['leads', page], baseUrl: 'http://localhost/CRM/',
    dashboards: {pages: []}, route: {page, pipeline, query: segment ? {...query, segment} : query, title: page}, navigation: {desktop: []}, creationTypes: {}};
  for (const name of ['format.js', 'ui.js', 'records.js', 'lead-details.js', 'tabs.js', 'shell.js', 'record-editor.js', 'record-types.js']) window.eval(read(name));
  loadApp(); await flush();
}
const query = () => Object.fromEntries(new URL(location.href).searchParams);
const current = () => window.CrmNextHost.pageSpec(pageName);
let pageName;
async function closeNamed(name, kind, key) {
  const host = window.CrmNextHost, W = window.CrmNextWorkspace, spec = host.spec(kind); pageName = name;
  expect(current().opens(window.TriplanNextConfig.route.query)).toBe(kind);
  for (const part of ['ensure', 'setup', 'loaded', 'mount', 'editor', 'rendered', 'headerMenu', 'companions', 'heartbeat', 'dirty', 'busy', 'leave', 'keep']) delete spec[part];
  Object.assign(spec, {load: async id => ({id, name: 'Fiche'}), render: () => '<h2 id="record-name">Fiche</h2>'});
  await W.open(host.idOf(key), kind, {reload: true}); await flush();
  expect(W.opened().map(String)).toEqual([key]);
  document.querySelector('#record-tabs [data-close="' + key + '"]').click(); await flush();
  expect(W.opened()).toEqual([]);
}

const ADDRESSES = [
  ['leads', 'leads?tab=groupTrip&lead_id=41', 'lead', '41', 'leads?tab=groupTrip'],
  ['leads', 'lead?tab=groupTrip&id=41', 'lead', '41', 'lead?tab=groupTrip'],
  ['leads', 'leads?tab=groupTrip&contact_id=7', 'contact', 'contact:7', 'leads?tab=groupTrip'],
  ['contacts', 'crm-contacts?segment=particulier&contact_id=7', 'contact', 'contact:7', 'crm-contacts?segment=particulier'],
  ['contacts', 'contacts?segment=particulier&id=7', 'contact', 'contact:7', 'contacts?segment=particulier'],
  ['contacts', 'contacts?segment=particulier&lead_id=41', 'lead', '41', 'contacts?segment=particulier'],
  ['editions', 'editions?edition_id=99&view=month', 'edition', 'edition:99', 'editions?view=month'],
  ['editions', 'edition?id=99', 'edition', 'edition:99', 'edition'],
  ['destinations', 'destination?destination_id=501', 'destination', 'destination:501', 'destination'],
  ['activities', 'activities?activity_id=71', 'activity', 'activity:71', 'activities'],
  ['evaluations', 'evaluations?evaluation_id=120001', 'evaluation', 'evaluation:120001', 'evaluations'],
  ['team-evaluations', 'team-evaluations?evaluation_id=7715', 'team-evaluation', 'team-evaluation:7715', 'team-evaluations'],
  ['prestataires', 'prestataires?provider_id=81', 'provider', 'provider:81', 'prestataires'],
  ['loyalty', 'loyalty?tab=accounts&contact_id=7', 'contact', 'contact:7', 'loyalty?tab=accounts'],
  ['travel-promotions', 'travel-promotions?promotion_id=7102', 'promotion', 'promotion:7102', 'travel-promotions'],
  ['commerce', 'commerce?tab=catalog&product_id=9106', 'product', 'product:9106', 'commerce?tab=catalog'],
  ['employees', 'employees?user_id=9101', 'employee', 'employee:9101', 'employees'],
  ['cash', 'cash?user_id=9201', 'cash', 'cash:9201', 'cash'],
  ['equipment', 'equipment?equipment_id=31', 'equipment', 'equipment:31', 'equipment'],
  ['account-deletions', 'account-deletions?deletion_id=7', 'account-deletion', 'account-deletion:7', 'account-deletions'],
  ['tasks', 'tasks?task_id=9101', 'task', 'task:9101', 'tasks'],
  ['task-types', 'task-types?type_id=general', 'task-type', 'task-type:general', 'task-types'],
  ['users', 'users?user_id=12', 'user', 'user:12', 'users'],
  ['users', 'roles?role_id=commercial', 'role', 'role:commercial', 'roles'],
];

test('every page that opens a linked record says which one, and is checked below', () => {
  // The code of each page registration: one that prepares the workspace for a linked record (hasTabs) has opens().
  const blocks = APP_ENTRY.flatMap(file => read(file).split(/(?=\bpage\('[\w-]+',\{match:)/).slice(1));
  const names = part => [...new Set(blocks.filter(part).map(block => block.match(/^page\('([\w-]+)'/)[1]))].sort();
  const linked = names(block => /hasTabs:(?!false)/.test(block));
  expect(names(block => /\bopens:/.test(block))).toEqual(linked);
  expect([...new Set(ADDRESSES.map(([name]) => name))].sort()).toEqual(linked);
});

test.each(ADDRESSES)('%s: %s leaves its %s out once closed', async (name, start, kind, key, left) => {
  await boot(start);
  await closeNamed(name, kind, key);
  expect(location.pathname + location.search).toBe('/CRM/' + left);
  expect(current().opens(query())).toBeNull();
});

test.each([
  ['a lead without its list', 'leads?lead_id=41', {pipeline: 'products'}, 'leads', 'lead', '41', 'leads?tab=products'],
  ['a lead moved to another list', 'leads?tab=groupTrip&lead_id=41', {pipeline: 'youVIP'}, 'leads', 'lead', '41', 'leads?tab=youVIP'],
  ['a list named the short way', 'leads?tab=activity&lead_id=41', {pipeline: 'activities'}, 'leads', 'lead', '41', 'leads?tab=activity'],
  ['a contact without its type', 'contacts?contact_id=7', {segment: 'entreprise'}, 'contacts', 'contact', 'contact:7', 'contacts?segment=entreprise'],
])('the reload shows the list the record had chosen: %s', async (_case, start, resolved, name, kind, key, left) => {
  await boot(start, resolved);
  await closeNamed(name, kind, key);
  expect(location.pathname + location.search).toBe('/CRM/' + left);
});
