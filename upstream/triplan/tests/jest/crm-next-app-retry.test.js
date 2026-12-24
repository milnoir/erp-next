// Every page of the application whose modules do not load (#1625): « Réessayer » loads it again, once, and never says
// « Action en cours de raccordement ». The pages come from the scripts, and a page this list misses fails the first test.
const fs = require('fs');
const path = require('path');
const { APP_ENTRY, loadApp } = require('./helpers/crm-next-entry');

const read = name => fs.readFileSync(path.resolve(__dirname, '../../assets/crm-next', name), 'utf8');
const flush = async () => { for (let i = 0; i < 200; i++) await Promise.resolve(); };
const originalLocation = Object.getOwnPropertyDescriptor(window, 'location');
// Registered page name => the route that opens it, when they differ.
const ROUTES = {dashboards: {page: 'dashboard-lead'}, personal: {page: 'profile'}, destinations: {page: 'destination'}, newsletter: {page: 'leads', pipeline: 'newsletter'}};
// page('name',{match: …}) or a loop: for(const [name,…] of [['a',…],['b',…]])crmHost.page(name,{match: …}).
const pages = [...new Set(APP_ENTRY.flatMap(file => [...read(file).matchAll(/\bpage\('([\w-]+)',\{match:|\bof \[(\[.*?\])\]\)crmHost\.page\(name,/g)]
  .flatMap(match => match[1] || [...match[2].matchAll(/\['([\w-]+)'/g)].map(entry => entry[1]))))];
// « home » and « leads » load no script of their own.
const WITHOUT = ['home', 'leads'];
let listeners, attempts;

beforeEach(() => {
  listeners = []; attempts = []; sessionStorage.clear();
  document.body.innerHTML = read('index.html').split('<body>')[1].split('</body>')[0];
  [document, window].forEach(target => { const add = target.addEventListener.bind(target); jest.spyOn(target, 'addEventListener').mockImplementation((type, callback, options) => { listeners.push([target, type, callback, options]); add(type, callback, options); }); });
  window.matchMedia = () => ({matches: false, addEventListener: () => {}, removeEventListener: () => {}});
  window.ResizeObserver = class { observe() {} disconnect() {} }; window.crypto.randomUUID = () => 'retry-session';
  window.TriplanNextData = {statuses: {}, payments: {}, lead: jest.fn(), contact: jest.fn(), counts: async () => ({}), list: jest.fn(async () => ({rows: [], total: 0, filtered: 0})), presence: jest.fn(async () => ({records: {}}))};
  window.CrmCreate = {configure: jest.fn(), open: jest.fn()}; window.TriplanNextActions = {request: jest.fn()};
  window.PrototypeControls = {enhance: jest.fn(), release: jest.fn()}; window.TriplanPipelineDropdown = {set: jest.fn()}; window.TriplanContactPhone = {render: jest.fn(), validate: () => true};
  window.PrototypeRecordActions = {enhance: jest.fn()};
  window.PrototypeLayout = {prepare: jest.fn(), workspaceState: jest.fn(), setPage: jest.fn(), refresh: jest.fn(), swap: jest.fn()};
  window.PrototypeWorkspace = {setProvider: jest.fn(async () => {}), reload: jest.fn(async () => {}), update: jest.fn(), selected: jest.fn(), filters: jest.fn()};
  window.TriplanUiMotion = {enabled: () => false, animate: jest.fn(), layout: (_nodes, change) => change()};
  window.TriplanRowContextMenu = {configure: jest.fn(), open: jest.fn()};
  // Every script fails, as on a lost connection.
  const append = document.head.append.bind(document.head);
  jest.spyOn(document.head, 'append').mockImplementation(node => { append(node); if (node.tagName !== 'SCRIPT') return; attempts.push(node.getAttribute('src')); queueMicrotask(() => node.onerror()); });
});

afterEach(() => {
  window.PrototypeTabs?.destroy?.();
  listeners.forEach(([target, type, callback, options]) => target.removeEventListener(type, callback, options));
  jest.restoreAllMocks(); Object.defineProperty(window, 'location', originalLocation);
  document.head.querySelectorAll('script,link').forEach(node => node.remove()); document.body.replaceChildren();
});

async function boot(name, query = {}) {
  const route = {page: name, pipeline: 'groupTrip', ...ROUTES[name]}, url = 'http://localhost/CRM/' + route.page;
  Object.defineProperty(window, 'location', {configurable: true, value: {href: url, pathname: '/CRM/' + route.page, search: '', hash: '', origin: 'http://localhost', replace: jest.fn(), assign: jest.fn()}});
  window.TriplanNextConfig = {user: {id: 9, name: 'Agent', initials: 'A'}, canManageRecords: true, allowedPages: ['leads', route.page], baseUrl: 'http://localhost/CRM/',
    dashboards: {pages: [{key: 'leads', page: 'dashboard-lead'}]}, route: {...route, query, title: name}, navigation: {desktop: []}, creationTypes: {}};
  for (const name of ['format.js', 'ui.js', 'records.js', 'lead-details.js', 'tabs.js', 'shell.js', 'record-editor.js', 'record-types.js']) window.eval(read(name));
  loadApp(); await flush();
}

test('every page the application registers is in the list below', async () => {
  const page = jest.spyOn(window.CrmNextHost, 'page');
  await boot('home');
  expect([...new Set(page.mock.calls.map(([name]) => name))].sort()).toEqual([...pages].sort());
});

test.each([...pages.filter(name => !WITHOUT.includes(name)).map(name => [name, {}]), ['prestataires', {tab: 'tarifs-transport'}]])('« Réessayer » loads « %s » again, once (%j)', async (name, query) => {
  await boot(name, query);
  const button = document.querySelector('[data-action^="retry-"]');
  expect(button).not.toBeNull();
  // The reason suits every page: it names no module of its own.
  expect(button.parentElement.textContent).toContain('Module indisponible. Réessayez.');
  const first = attempts.length; expect(first).toBeGreaterThan(0);
  button.click(); await flush();
  expect(attempts.slice(first)).toEqual(attempts.slice(0, first));
  expect(document.querySelector('#toast').textContent).toBe('');
});

test('an action nobody registered still says so', async () => {
  await boot('payroll');
  const button = document.createElement('button'); button.dataset.action = 'not-connected'; document.querySelector('main').append(button); button.click();
  expect(document.querySelector('#toast').textContent).toContain('Action en cours de raccordement');
});
