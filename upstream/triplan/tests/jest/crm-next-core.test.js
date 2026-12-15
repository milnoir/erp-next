// CRM Next shared core (#1017): core files reach only the core; a module reaches the core, itself and the
// modules it declares. The same rules run in scripts/build-crm-next.py --check-core. See docs/crm-next-core.md.
// Portable (#1096): another application runs this suite on its bundle, which holds the core and only the modules
// it chose; files the manifest does not list are the application's (labelled triplan here).
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '../../assets/crm-next');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'core-manifest.json'), 'utf8'));
const DEFINITION = /\b(?:window|globalThis|self)(?:\.([A-Za-z_]\w*)|\[\s*['"]([A-Za-z_]\w*)['"]\s*\])\s*(?:=(?!=)|\|\|=|\?\?=)/g;
const FILE_REFERENCE = /['"`]((?:[\w.-]+\/)*[\w.-]+\.(?:js|css))['"`?]/g;

const owners = new Map(manifest.core.map(name => [name, 'core']));
for (const [module, spec] of Object.entries(manifest.modules)) for (const name of spec.files) owners.set(name, module);
const owner = rel => owners.get(rel) || [...owners].find(([name]) => name.endsWith('/') && rel.startsWith(name))?.[1] || 'triplan';
const reachable = group => new Set(group === 'core' ? ['core'] : ['core', group, ...(manifest.modules[group].uses || [])]);

const present = rel => fs.existsSync(path.join(root, rel));
const presentModules = new Set(Object.entries(manifest.modules).filter(([, spec]) => spec.files.some(present)).map(([module]) => module));
const scripts = [
  ...fs.readdirSync(root).filter(name => name.endsWith('.js')),
  ...(present('vendor') ? fs.readdirSync(path.join(root, 'vendor')).filter(name => name.endsWith('.js')).map(name => 'vendor/' + name) : []),
];
const texts = new Map(scripts.map(rel => [rel, fs.readFileSync(path.join(root, rel), 'utf8')]));

const bundleFile = name => present(name) && fs.statSync(path.join(root, name)).isFile();

function violations(sources = texts, isFile = bundleFile) {
  const defined = new Map();
  for (const [rel, text] of sources) {
    for (const match of text.matchAll(DEFINITION)) {
      const name = match[1] || match[2];
      if (name.length > 5 && !(manifest.ignoredGlobals || []).includes(name)) defined.set(name, new Set([...(defined.get(name) || []), owner(rel)]));
    }
  }
  const problems = [];
  // A module that names an earlier global the compatibility module provides lists that module in its uses (#1187).
  const provider = manifest.legacyNames.module, earlier = new RegExp(manifest.legacyNames.pattern, 'g');
  const quoted = new RegExp(`['"](${manifest.legacyNames.pattern})['"]`, 'g');
  const provided = new Set((manifest.modules[provider]?.files || []).flatMap(rel => [...(sources.get(rel) || '').matchAll(quoted)].map(match => match[1])));
  for (const [rel, text] of sources) {
    const group = owner(rel);
    if (group === 'triplan') continue;
    const allowed = reachable(group);
    if (group !== 'core' && group !== provider && !allowed.has(provider)) text.split('\n').forEach((line, index) => {
      for (const word of [...new Set(line.match(earlier) || [])].sort()) if (provided.has(word)) problems.push(`${rel}:${index + 1}: ${group} file names the earlier global ${word}: list ${provider} in its uses`);
    });
    text.split('\n').forEach((line, index) => {
      for (const word of new Set(line.match(/[A-Za-z_]\w{5,}/g) || [])) {
        const groups = defined.get(word);
        if (groups && ![...groups].some(g => allowed.has(g))) problems.push(`${rel}:${index + 1}: ${group} file references ${word} (${[...groups].join('/')})`);
      }
      for (const [, name] of line.matchAll(FILE_REFERENCE)) {
        if (isFile(name) && !allowed.has(owner(name))) problems.push(`${rel}:${index + 1}: ${group} file loads ${name} (${owner(name)})`);
      }
    });
  }
  return problems;
}

test('every core file and every file of a module in the bundle exists, and modules only use declared modules', () => {
  const listed = [...owners].filter(([name, group]) => (group === 'core' || presentModules.has(group)) && !present(name)).map(([name]) => name);
  expect(listed).toEqual([]);
  for (const spec of Object.values(manifest.modules)) for (const used of spec.uses || []) expect(Object.keys(manifest.modules)).toContain(used);
  // A module the application chose brings the modules it uses.
  const missing = [...presentModules].flatMap(module => (manifest.modules[module].uses || []).filter(used => !presentModules.has(used)).map(used => `${module} uses ${used}`));
  expect(missing).toEqual([]);
});

test('no core or module file reaches a Triplan global or file, or an undeclared module', () => {
  expect(violations()).toEqual([]);
});

test('the check catches a core file that names an application global or loads an application file', () => {
  // A synthetic application file, so the suite runs in any application's bundle.
  const sources = new Map(texts);
  sources.set('application-only.js', 'window.ApplicationOnlyThing = {tone() {}};');
  sources.set('format.js', texts.get('format.js') + "\nwindow.ApplicationOnlyThing.tone('x');loadScript('application-only.js');");
  expect(violations(sources, name => name === 'application-only.js' || bundleFile(name))).toEqual([
    expect.stringMatching(/^format\.js:\d+: core file references ApplicationOnlyThing \(triplan\)$/),
    expect.stringMatching(/^format\.js:\d+: core file loads application-only\.js \(triplan\)$/),
  ]);
});

test('Triplan words in core files never increase (vocabulary ratchet)', () => {
  const pattern = new RegExp(manifest.vocabulary.pattern, 'gi');
  const counts = Object.fromEntries(Object.keys(manifest.vocabulary.counts).map(name => [name, (fs.readFileSync(path.join(root, name), 'utf8').match(pattern) || []).length]));
  for (const [name, recorded] of Object.entries(manifest.vocabulary.counts)) expect({name, count: counts[name]}).toEqual({name, count: Math.min(counts[name], recorded)});
});

test('earlier global names in core files never increase (legacy-name ratchet, #1187)', () => {
  // Every core script, listed or not: one that is not listed may name none.
  const pattern = new RegExp(manifest.legacyNames.pattern, 'g'), recorded = manifest.legacyNames.counts;
  const scripts = [...owners].filter(([name, group]) => group === 'core' && name.endsWith('.js') && present(name)).map(([name]) => name);
  const counts = Object.fromEntries(scripts.map(name => [name, (fs.readFileSync(path.join(root, name), 'utf8').match(pattern) || []).length]));
  for (const name of scripts) expect({name, count: counts[name]}).toEqual({name, count: Math.min(counts[name], recorded[name] || 0)});
  expect(counts['workspace-host.js']).toBe(0);
  expect(counts['hooks.js']).toBe(0);
});

test('core and module scripts never send more requests outside the transport (request ratchet, #1187)', () => {
  const {pattern, ignore, counts} = manifest.ownRequests, expression = new RegExp(pattern, 'g');
  const ignored = name => ignore.some(item => name === item || (item.endsWith('/') && name.startsWith(item)));
  const scripts = [...owners.keys()].filter(name => name.endsWith('.js') && !ignored(name) && present(name));
  for (const name of scripts) {
    const count = (fs.readFileSync(path.join(root, name), 'utf8').match(expression) || []).length;
    expect({name, count}).toEqual({name, count: Math.min(count, counts[name] || 0)});
  }
  for (const name of ['workspace-actions.js', 'workspace-preferences.js', 'collection-table.js', 'create-wizards.js']) expect(counts[name]).toBeUndefined();
});

test('a module that names an earlier global must use the compatibility module (#1187)', () => {
  const [module, spec] = Object.entries(manifest.modules).find(([name, item]) => name !== manifest.legacyNames.module && item.files.some(rel => rel.endsWith('.js') && texts.has(rel)));
  const rel = spec.files.find(name => name.endsWith('.js') && texts.has(name));
  const sources = new Map(texts);
  sources.set(rel, texts.get(rel) + '\nwindow.PrototypeControls.enhance(document.body);');
  const uses = spec.uses;
  spec.uses = (uses || []).filter(name => name !== manifest.legacyNames.module);
  try {
    expect(violations(sources)).toContainEqual(`${rel}:${sources.get(rel).split('\n').length}: ${module} file names the earlier global PrototypeControls: list ${manifest.legacyNames.module} in its uses`);
  } finally { spec.uses = uses; }
});

const legacyModule = manifest.modules[manifest.legacyNames.module]?.files.find(rel => present(rel));
(legacyModule ? describe : describe.skip)('compatibility module legacy-names (#1187)', () => {
  const pairs = [['CrmNextConfig', 'TriplanNextConfig'], ['CrmNextControls', 'PrototypeControls'], ['CrmNextLayout', 'PrototypeLayout'], ['CrmNextTabs', 'PrototypeTabs']];
  const reset = () => pairs.flat().forEach(name => { delete window[name]; });
  const load = () => window.eval(fs.readFileSync(path.join(root, legacyModule), 'utf8'));
  afterEach(() => { reset(); load(); });

  test('each neutral name reads and writes its earlier name', () => {
    const stub = {enhance: () => {}};
    window.PrototypeControls = stub;
    expect(window.CrmNextControls).toBe(stub);
    const next = {enhance: () => {}};
    window.CrmNextControls = next;
    expect(window.PrototypeControls).toBe(next);
    // A test or page that deletes and redefines the earlier name is still seen through the neutral one.
    delete window.PrototypeControls;
    expect(window.CrmNextControls).toBeUndefined();
    window.PrototypeControls = stub;
    expect(window.CrmNextControls).toBe(stub);
  });

  test('names set before or after it loads, under either name, resolve to the same object', () => {
    reset();
    const config = {user: {id: 7}}, controls = {enhance: () => {}}, kept = {kept: true};
    window.TriplanNextConfig = config;       // earlier name before: the page bootstrap
    window.CrmNextControls = controls;       // neutral name before
    window.CrmNextLayout = {lost: true};      // both before: the earlier value is kept
    window.PrototypeLayout = kept;
    load();
    expect(window.TriplanNextConfig).toBe(config);
    expect(window.CrmNextConfig).toBe(config);
    expect(window.PrototypeControls).toBe(controls);
    expect(window.CrmNextControls).toBe(controls);
    expect(window.CrmNextLayout).toBe(kept);
    const tabs = {sync: () => {}}, later = {sync: () => {}};
    window.PrototypeTabs = tabs;              // earlier name after
    expect(window.CrmNextTabs).toBe(tabs);
    window.CrmNextTabs = later;               // neutral name after
    expect(window.PrototypeTabs).toBe(later);
    load();                                   // loading twice changes nothing
    expect([window.CrmNextTabs, window.CrmNextConfig, window.CrmNextControls]).toEqual([later, config, controls]);
  });
});
