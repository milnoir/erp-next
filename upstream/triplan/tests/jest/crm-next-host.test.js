const fs = require('fs');
const path = require('path');
const read = name => fs.readFileSync(path.join(__dirname, '../../assets/crm-next', name), 'utf8');

// The tasks and users modules register their kinds in their entry files (#1094), on the shared workspace;
// app.js registers Triplan's kinds at load: replay only that registration block.
const appSource = read('app.js');
const registration = appSource.slice(appSource.indexOf('  const crmHost=window.CrmNextHost'), appSource.indexOf('  // The shared record workspace'));

// The helpers app.js used before the shared host (#1017), kept to prove the registry changes nothing.
const legacy = {
  kindOf: key => String(key).startsWith('user:') ? 'user' : String(key).startsWith('role:') ? 'role' : String(key).startsWith('contact:') ? 'contact' : String(key).startsWith('edition:') ? 'edition' : String(key).startsWith('destination:') ? 'destination' : String(key).startsWith('activity:') ? 'activity' : String(key).startsWith('evaluation:') ? 'evaluation' : String(key).startsWith('provider:') ? 'provider' : String(key).startsWith('task:') ? 'task' : String(key).startsWith('task-type:') ? 'task-type' : 'lead',
  idOf: key => legacy.kindOf(key) === 'role' ? String(key).slice(5) : legacy.kindOf(key) === 'task-type' ? String(key).slice(10) : Number(String(key).replace(/^(contact|edition|destination|activity|evaluation|provider|user|task):/, '')),
  keyOf: (id, kind) => kind === 'lead' ? Number(id) : kind + ':' + (kind === 'role' || kind === 'task-type' ? String(id) : Number(id)),
  shape: kind => ({task: 'contactWorkspace', 'task-type': 'contactWorkspace', user: 'contactWorkspace', role: 'contactWorkspace', contact: 'contactWorkspace', edition: 'editionWorkspace', destination: 'destinationWorkspace', activity: 'activityWorkspace', provider: 'providerWorkspace', evaluation: 'evaluationWorkspace'})[kind] || 'workspace',
};

let host;
beforeEach(() => {
  window.eval(read('host.js'));
  ['workspace-host.js', 'task-host.js', 'user-host.js'].forEach(name => window.eval(read(name)));
  host = new Function(registration + '\nreturn crmHost;')();
});

test('kind and id of every tab key match the previous helpers', () => {
  const keys = [12, '12', null, 'contact:7', 'edition:3001', 'destination:9001', 'activity:4001', 'evaluation:120001',
    'provider:8101', 'user:81001', 'role:administrator', 'role:crm_photo', 'task:9101', 'task-type:custom_call', 'unknown:4'];
  for (const key of keys) {
    expect(host.kindOf(key)).toBe(legacy.kindOf(key));
    expect(host.idOf(key)).toEqual(legacy.idOf(key));
  }
});

test('tab keys, record ids and loading shapes match the previous helpers', () => {
  const kinds = ['lead', 'contact', 'edition', 'destination', 'activity', 'evaluation', 'provider', 'user', 'role', 'task', 'task-type', 'unregistered'];
  for (const kind of kinds) {
    for (const id of [5, '5', 'administrator']) expect(host.keyOf(id, kind)).toEqual(legacy.keyOf(id, kind));
    expect(host.spec(kind)?.shape || 'workspace').toBe(legacy.shape(kind));
  }
  expect(host.recordId('5', 'role')).toBe('5');
  expect(host.recordId('5', 'edition')).toBe(5);
});

test('only users and roles are access kinds; five kinds have record-scoped rights', () => {
  const kinds = ['lead', 'contact', 'edition', 'destination', 'activity', 'evaluation', 'provider', 'user', 'role', 'task', 'task-type'];
  expect(kinds.filter(kind => host.spec(kind).access)).toEqual(['user', 'role']);
  expect(kinds.filter(kind => host.spec(kind).scoped)).toEqual(['edition', 'destination', 'activity', 'evaluation', 'provider']);
});

test('the default kind opens bare ids; the modules\' kinds carry their lifecycle', () => {
  expect(host.defaultKind()).toBe('lead');
  expect(host.spec('task').mount).toEqual(expect.any(Function));
  expect(host.spec('role').run).toEqual(expect.any(Function));
});

describe('pages and services', () => {
  // A host without the workspace: its pages and services stand alone.
  beforeEach(() => {
    window.eval(read('host.js'));
    host = window.CrmNextHost;
  });

  test('start mounts the first matching page, keeps the first registration order, and falls back', () => {
    const mounted = [];
    host.page('a', {match: () => false, mount: () => mounted.push('a')})
      .page('b', {match: () => true, mount: () => mounted.push('b')})
      .page('c', {match: () => true, mount: () => mounted.push('c')});
    expect(host.start(() => mounted.push('fallback'))).toBe('b');
    host.page('a', {match: () => true, mount: () => mounted.push('a2')});
    expect(host.start()).toBe('a');
    expect(mounted).toEqual(['b', 'a2']);
    window.eval(read('host.js'));
    const other = window.CrmNextHost;
    const fallback = jest.fn();
    expect(other.start(fallback)).toBeNull();
    expect(fallback).toHaveBeenCalledTimes(1);
  });

  test('the lifecycle wraps start(): before(page), the page or the fallback, then after(name)', () => {
    const calls = [];
    host.lifecycle({before: page => calls.push('before:' + (page?.name ?? '-')), after: name => calls.push('after:' + name), fallback: () => calls.push('pending')});
    const spec = match => ({match, mount: () => calls.push('list'), list: 'fiches', width: 400, opens: query => query.id ? 'thing' : null});
    host.page('list', spec(() => false));
    expect(host.start()).toBeNull();
    expect(calls).toEqual(['before:-', 'pending', 'after:null']);
    calls.length = 0;
    host.page('list', spec(() => true));
    expect(host.start(() => calls.push('given'))).toBe('list');
    expect(calls).toEqual(['before:list', 'list', 'after:list']);
    expect(host.pageSpec('list')).toEqual(expect.objectContaining({name: 'list', list: 'fiches', width: 400}));
    expect(host.pageSpec('list').opens({id: 3})).toBe('thing');
    expect(host.pageSpec('absent')).toBeUndefined();
  });

  test('script loaders cache per loader and allow a retry after a failure', async () => {
    const load = host.scriptLoader({error: 'Indisponible.'});
    const first = load('x.js');
    expect(load('x.js')).toBe(first);
    const node = document.head.querySelector('script[src="x.js"]');
    node.onerror();
    await expect(first).rejects.toThrow('Indisponible.');
    expect(document.head.querySelector('script[src="x.js"]')).toBeNull();
    const retry = load('x.js');
    expect(retry).not.toBe(first);
    document.head.querySelector('script[src="x.js"]').onload();
    await expect(retry).resolves.toBeUndefined();
    expect(host.scriptLoader()('x.js')).not.toBe(retry);
    // The error may be read when the load fails (the workspace's shared loader names the application's module).
    let message = 'Avant.';
    const late = host.scriptLoader({error: () => message})('y.js');
    message = 'Après.';
    document.head.querySelector('script[src="y.js"]').onerror();
    await expect(late).rejects.toThrow('Après.');
  });

  test('styles load once; links stay same-origin; the toast hides after 3.5 s', () => {
    host.loadStyle('a.css');
    host.loadStyle('a.css');
    expect(document.head.querySelectorAll('link[data-next-style="a.css"]')).toHaveLength(1);
    expect(host.safeHref('/CRM/leads', location.origin)).toBe(location.origin + '/CRM/leads');
    expect(host.safeHref('https://elsewhere.example/x', location.origin)).toBe('');
    jest.useFakeTimers();
    document.body.innerHTML = '<div id="toast"></div>';
    host.notify('Enregistré.');
    expect(document.querySelector('#toast').className).toBe('visible');
    jest.advanceTimersByTime(3500);
    expect(document.querySelector('#toast').className).toBe('');
    jest.useRealTimers();
  });
});
