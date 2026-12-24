/**
 * The record an address names leaves it when it closes (#1713), once for every kind, in the shared workspace
 * (workspace-host.js): reloading the page then opens nothing. Core shell and core scripts only; the page's opens()
 * tells which parameters name a record, and its closed(url) completes what is left.
 */
const fs = require('fs');
const path = require('path');

const BUNDLE = path.resolve(__dirname, '../../assets/crm-next');
const read = name => fs.readFileSync(path.join(BUNDLE, name), 'utf8');
const flush = async () => { for (let i = 0; i < 100; i++) await Promise.resolve(); };
const shell = read('shell.html');
const CORE_SCRIPTS = [...shell.matchAll(/<script defer src="([^"]+)"/g)].map(match => match[1]);
let listeners;

beforeEach(() => {
  listeners = []; sessionStorage.clear();
  document.body.innerHTML = shell.split('<body>')[1].split('</body>')[0];
  [document, window].forEach(target => { const add = target.addEventListener.bind(target); jest.spyOn(target, 'addEventListener').mockImplementation((type, callback, options) => { listeners.push([target, type, callback, options]); add(type, callback, options); }); });
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new Event('close')); };
  window.matchMedia = () => ({matches: false, addEventListener: () => {}, removeEventListener: () => {}});
  window.ResizeObserver = class { observe() {} disconnect() {} };
  window.crypto.randomUUID = () => 'record-address-key';
  delete window.CrmNextWorkspace;
});

afterEach(() => {
  window.CrmNextTabs?.destroy?.();
  listeners.forEach(([target, type, callback, options]) => target.removeEventListener(type, callback, options));
  jest.restoreAllMocks(); document.head.querySelectorAll('script,link,base').forEach(node => node.remove()); document.body.replaceChildren();
  history.replaceState(null, '', '/');
});

// Notes are the default kind (bare numeric keys), cards have a prefix, labels a text id. Two notes share a group.
const opens = route => Number(route.card_id) > 0 ? 'card' : route.label_id ? 'label' : Number(route.note_id || route.id) > 0 ? 'note' : null;
const together = {name: 'Ensemble', tabs: [{id: 1, name: 'Note 1'}, {id: 2, name: 'Note 2'}]};
async function boot(address, page = {}) {
  history.replaceState({kept: true}, '', address);
  const query = Object.fromEntries(new URL(location.href).searchParams);
  window.CrmNextConfig = {user: {id: 9, name: 'Agent', initials: 'A'}, environment: 'Test', baseUrl: 'http://localhost/CRM/', allowedPages: ['notes'],
    route: {page: 'notes', query, title: 'Notes'}, navigation: {desktop: []}, creationTypes: {}};
  CORE_SCRIPTS.forEach(name => window.eval(read(name)));
  const host = window.CrmNextHost, W = window.CrmNextWorkspace, shape = {icon: 'file', shape: 'workspace', render: record => '<h2 id="record-name">' + record.name + '</h2>'};
  host.kind('note', {...shape, default: true, label: 'note', load: async id => ({id, name: 'Note ' + id}), companions: note => note.id < 3 ? together : null});
  host.kind('card', {...shape, label: 'carte', load: async id => { if (id === 404) throw Error('Carte introuvable'); return {id, name: 'Carte ' + id}; }});
  host.kind('label', {...shape, textId: true, label: 'étiquette', load: async id => ({id, name: 'Étiquette ' + id})});
  host.page('notes', {match: () => true, list: 'notes', opens, ...page, mount() {
    W.region('notes', 'notes-page').hidden = false; window.CrmNextLayout.prepare('notes', {hasTabs: true});
    document.querySelector('.skip-link').href = location.href.split('#')[0] + '#notes-page';
    const kind = page.opens === undefined ? opens(query) : null;
    if (kind) void W.open(kind === 'card' ? query.card_id : kind === 'label' ? query.label_id : query.note_id || query.id, kind);
  }});
  host.start(); await flush(); return W;
}
const address = () => location.pathname + location.search + location.hash;
const button = key => document.querySelector('#record-tabs [data-close="' + key + '"]');
const close = async key => { button(key).click(); await flush(); };

test.each([
  ['the default kind', '/CRM/notes?note_id=5', 5, '/CRM/notes'],
  ['a prefixed kind', '/CRM/notes?card_id=7', 'card:7', '/CRM/notes'],
  ['a text id', '/CRM/notes?label_id=a_faire', 'label:a_faire', '/CRM/notes'],
  ['the list\'s own parameters', '/CRM/notes?tab=mine&note_id=5&status=new&page=5#haut', 5, '/CRM/notes?tab=mine&status=new&page=5#haut'],
  ['two parameters for one record', '/CRM/notes?note_id=5&id=5', 5, '/CRM/notes'],
  ['a second record the page did not open', '/CRM/notes?card_id=7&note_id=5', 'card:7', '/CRM/notes'],
  ['a record that failed to open', '/CRM/notes?card_id=404&tab=mine', 'card:404', '/CRM/notes?tab=mine'],
])('closing the named record takes it out of the address: %s', async (_case, start, key, left) => {
  const W = await boot(start), entries = history.length;
  expect(W.opened()).toEqual([key]); expect(address()).toBe(start);
  await close(key);
  expect(W.opened()).toEqual([]); expect(address()).toBe(left);
  expect(opens(Object.fromEntries(new URL(location.href).searchParams))).toBeNull();
  // The same history entry, with its state.
  expect(history.length).toBe(entries); expect(history.state).toEqual({kept: true});
});

test('closing another record leaves the address alone, even with the same number', async () => {
  const start = '/CRM/notes?card_id=7&status=9', W = await boot(start);
  await W.open(7, 'note'); await W.open(8, 'card'); await W.open(9, 'note'); await flush();
  for (const key of [7, 'card:8', 9]) { await close(key); expect(address()).toBe(start); }
  await close('card:7'); expect(address()).toBe('/CRM/notes?status=9');
});

test('in a group of tabs only the named record counts; « Tout fermer » closes it too', async () => {
  const W = await boot('/CRM/notes?note_id=1&tab=mine');
  expect([...document.querySelectorAll('#record-tabs .tab-group .record-tab')].map(tab => tab.dataset.tabId)).toEqual(['1', '2']);
  await W.open(2); await flush(); await close(2);
  expect(W.opened()).toEqual([1]); expect(address()).toBe('/CRM/notes?note_id=1&tab=mine');
  await W.open(2); await W.open(7, 'card'); await flush();
  document.querySelector('.close-all').click(); await flush();
  expect(W.opened()).toEqual([]); expect(address()).toBe('/CRM/notes?tab=mine');
});

test('a record that stays open stays in the address: a draft kept, a kind that refuses to leave', async () => {
  const start = '/CRM/notes?card_id=7', W = await boot(start), spec = window.CrmNextHost.spec('card');
  window.CrmConfirm.open = jest.fn(async () => false); spec.dirty = () => true;
  await close('card:7');
  expect(window.CrmConfirm.open).toHaveBeenCalledTimes(1); expect(W.opened()).toEqual(['card:7']); expect(address()).toBe(start);
  delete spec.dirty; spec.leave = () => false; await close('card:7');
  expect(W.opened()).toEqual(['card:7']); expect(address()).toBe(start);
});

test('the address is read as it is now: a page may have rewritten it since it opened', async () => {
  await boot('/CRM/notes?note_id=5');
  history.replaceState(history.state, '', '/CRM/notes?note_id=5&tab=board'); await close(5);
  expect(address()).toBe('/CRM/notes?tab=board');
});

test('the skip link follows the address and keeps its target, whatever the page\'s <base>', async () => {
  document.head.insertAdjacentHTML('beforeend', '<base href="http://localhost/assets/crm-next/">');
  await boot('/CRM/notes?note_id=5&tab=mine');
  await close(5);
  expect(document.querySelector('.skip-link').href).toBe('http://localhost/CRM/notes?tab=mine#notes-page');
});

test('closed(url) completes the address its record left, and runs for that record only', async () => {
  const closed = jest.fn(url => url.searchParams.set('list', 'archive')), W = await boot('/CRM/notes?note_id=5', {closed});
  await W.open(6); await flush(); await close(6);
  expect(closed).not.toHaveBeenCalled(); expect(address()).toBe('/CRM/notes?note_id=5');
  await close(5);
  expect(closed).toHaveBeenCalledTimes(1); expect(address()).toBe('/CRM/notes?list=archive');
});

test('a page without opens() keeps its address: its parameters are its own', async () => {
  const W = await boot('/CRM/notes?note_id=5', {opens: null});
  await W.open(5); await flush(); await close(5);
  expect(address()).toBe('/CRM/notes?note_id=5');
});
