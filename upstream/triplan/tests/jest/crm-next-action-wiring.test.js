/**
 * One handler per data-action (#1625). The workspace dispatches every [data-action] click (workspace-host.js); a name
 * it does not know shows « Action en cours de raccordement ». A page's button is known when the page registers it with
 * CrmNextWorkspace.extend({actions: {'name': handler}}). A listener on one element may keep its own button, provided it
 * stops the click there; on `document`, where the workspace listens, stopping it is too late. Reads every script of the
 * bundle present, so each application checks its own files too.
 */
const fs = require('fs');
const path = require('path');

const BUNDLE = path.resolve(__dirname, '../../assets/crm-next');
const files = fs.readdirSync(BUNDLE).filter(name => name.endsWith('.js'));
const sources = new Map(files.map(name => [name, fs.readFileSync(path.join(BUNDLE, name), 'utf8')]));
const core = new Set([...sources.get('workspace-host.js').matchAll(/case '([\w-]+)':/g)].map(match => match[1]));
const all = [...sources.values()].join('\n');
const LISTENER = /\.closest\((["'`])\[data-action=(\\?["'])([\w-]+)\2\]\1\)/g;
const STOP = /^\s*\)*\s*\{?\s*(?:event\.preventDefault\(\);\s*)?event\.stop(?:Immediate)?Propagation\(\)/;

// The listeners that read an action by hand: {file, name, on, stops}; `on` is what the closest listener above is added to.
const target = before => [...before.matchAll(/([\w$]+)\??\.addEventListener\(/g)].pop()?.[1];
const read = (name, source) => [...source.matchAll(LISTENER)].map(match => ({file: name, name: match[3], on: target(source.slice(0, match.index)), stops: STOP.test(source.slice(match.index + match[0].length))}));
const listeners = files.flatMap(name => read(name, sources.get(name)));
// The retry buttons a script offers: action:'retry-x', action:failed?'retry-x':null or data-action="x-retry" in its markup.
const offered = source => [...new Set([...source.matchAll(/\baction:(?:[^,{}'"]*\?)?\s*'([a-z-]+)'|(?<!\[)data-action="([a-z-]+)"/g)].map(match => match[1] || match[2]))].filter(name => /^retry-|-retry$/.test(name));
const registered = (name, source) => new RegExp("'" + name + "':\\s*(?:async\\s*)?(?:\\([^)]*\\)|\\w+)\\s*=>\\s*(?!\\{\\s*\\})").test(source);

test('a listener that reads an action by hand stops the click, so the workspace does not handle it a second time', () => {
  expect(listeners.length).toBeGreaterThan(0);
  expect(listeners.filter(listener => !core.has(listener.name) && (!listener.stops || ['document', 'window'].includes(listener.on)))).toEqual([]);
});

test('every « Réessayer » button has a handler', () => {
  const missing = files.flatMap(file => offered(sources.get(file))
    .filter(name => !core.has(name) && !registered(name, all) && !listeners.some(listener => listener.name === name))
    .map(name => file + ': ' + name));
  expect(files.flatMap(file => offered(sources.get(file))).length).toBeGreaterThan(0);
  expect(missing).toEqual([]);
});

test('the checks catch the faulty forms', () => {
  const faulty = `document.addEventListener('click',event=>{if(event.target.closest('[data-action="retry-x"]'))void ready();});`;
  expect(read('x.js', faulty)).toEqual([{file: 'x.js', name: 'retry-x', on: 'document', stops: false}]);
  expect(read('x.js', faulty.replace('document', 'root').replace('void ready();', '{event.stopPropagation();void ready();}'))[0]).toMatchObject({on: 'root', stops: true});
  expect(offered(`empty({action:error.retry?'retry-a':null});empty({action:'retry-b'});'<button data-action="c-retry">';$('[data-action="retry-d"]')`)).toEqual(['retry-a', 'retry-b', 'c-retry']);
  expect(registered('retry-x', "W.extend({actions:{'retry-x':()=>{void ready();}}});")).toBe(true);
  // An empty entry only hides the message while a second listener does the work.
  expect(registered('retry-x', "actions:{'retry-x':()=>{}}")).toBe(false);
  expect(registered('retry-x', "empty({action:'retry-x',label:'Réessayer'})")).toBe(false);
});
