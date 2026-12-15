/**
 * The shared host (host.js, #1017) on its own: pages, lifecycle, script and style loaders, links and the toast.
 * Triplan's record kinds on the shared workspace are tested in crm-next-triplan.test.js.
 */
const fs = require('fs');
const path = require('path');
const read = name => fs.readFileSync(path.join(__dirname, '../../assets/crm-next', name), 'utf8');

let host;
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
