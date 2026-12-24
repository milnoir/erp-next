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
  // The compatibility module is Triplan's (#1298): no other module lists it in its uses.
  const provider = manifest.legacyNames.module;
  for (const [name, item] of Object.entries(manifest.modules)) if (name !== provider && (item.uses || []).includes(provider)) problems.push(`core-manifest.json: module ${name} lists ${provider} in its uses`);
  for (const [rel, text] of sources) {
    const group = owner(rel);
    if (group === 'triplan') continue;
    const allowed = reachable(group);
    text.split('\n').forEach((line, index) => {
      for (const word of new Set(line.match(/[A-Za-z_]\w{5,}/g) || [])) {
        const groups = defined.get(word);
        // The compatibility module lists the names of other modules' globals in its table without using them (#1298).
        if (groups && ![...groups].some(g => allowed.has(g)) && group !== provider) problems.push(`${rel}:${index + 1}: ${group} file references ${word} (${[...groups].join('/')})`);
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

test("each module's shell files have one place, after a line of the core shell (#1304)", () => {
  // A project's shell is composed from shell.html and the manifest alone (compose_project() in build-crm-next.py).
  const LINE = /^\s*(?:<link (?:id="\w+" )?rel="stylesheet" href="([^"]+)">|<script defer src="([^"]+)"><\/script>|(<!--\w+-->))$/;
  const lines = fs.readFileSync(path.join(root, 'shell.html'), 'utf8').split('\n').map(line => line.match(LINE)?.slice(1).find(Boolean)).filter(Boolean);
  const placed = Object.entries(manifest.modules).filter(([, spec]) => spec.shell);
  expect([...manifest.shellOrder].sort()).toEqual(placed.map(([module]) => module).sort());
  for (const [module, spec] of placed) {
    const anchors = Object.keys(spec.shell), files = Object.values(spec.shell).flat();
    expect({module, anchors: anchors.filter(anchor => lines.filter(line => line === anchor).length !== 1)}).toEqual({module, anchors: []});
    expect({module, files: files.filter((name, index) => !spec.files.includes(name) || files.indexOf(name) !== index)}).toEqual({module, files: []});
  }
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

// Hooks (#1297): every hook a core or module file reads is in « Hooks (#1297) » of docs/crm-next-core.md, the
// reference applications copy; a hook is read with a string name, directly or through a helper that forwards it.
const hookDocument = path.join(__dirname, '../../docs/crm-next-core.md');
const HOOK_READ = /CrmNextHooks\??\.get\(\s*(?:(['"])([^'"]*)\1\s*(\+)?|(\w*))/g;
const HOOK_HELPER = /function\s+(\w+)\s*\(\s*(\w+)\s*\)\s*\{\s*return\s+window\.CrmNextHooks\??\.get\(\s*\2\s*\)|(?:const|let|var)\s+(\w+)\s*=\s*\(?\s*(\w+)\s*\)?\s*=>\s*window\.CrmNextHooks\??\.get\(\s*\4\s*\)/g;
function hookReference(document) {
  const section = /^### Hooks \(#1297\)\n([\s\S]*?)(?=^#)/m.exec(document + '\n#');
  if (!section) return null;
  return new Set([...section[1].matchAll(/^\|([^|\n]*)\|/gm)].flatMap(row => [...row[1].matchAll(/`([^`]+)`/g)].map(match => match[1])));
}
function hookProblems(sources = texts, document = fs.existsSync(hookDocument) ? fs.readFileSync(hookDocument, 'utf8') : '') {
  const reference = hookReference(document);
  if (!reference) return ['docs/crm-next-core.md has no « Hooks (#1297) » table: every hook the core reads is described there'];
  const prefixes = new Set([...reference].filter(name => name.includes('<')).map(name => name.split('<')[0]));
  const covered = (name, dynamic) => dynamic ? prefixes.has(name) : reference.has(name) || [...prefixes].some(prefix => name.startsWith(prefix) && name !== prefix);
  const problems = [];
  for (const [rel, source] of sources) {
    const group = owner(rel);
    if (rel === 'hooks.js' || (group !== 'core' && !presentModules.has(group)) || group === 'triplan') continue;
    const helpers = [...source.matchAll(HOOK_HELPER)].map(match => match[1] || match[3]);
    const reads = [];
    let computed = 0;
    for (const match of source.matchAll(HOOK_READ)) if (match[1]) reads.push([match[2], !!match[3]]); else computed++;
    for (const helper of new Set(helpers)) {
      for (const match of source.matchAll(new RegExp(`(?<!function )\\b${helper}\\(\\s*(?:(['"])([^'"]*)\\1\\s*(\\+)?)?`, 'g'))) {
        if (match[1]) reads.push([match[2], !!match[3]]);
        else if (!/^\w+\s*\)\s*\{/.test(source.slice(match.index + match[0].length))) computed++;
      }
    }
    if (computed > helpers.length) problems.push(`${rel}: reads a hook through a computed name; name it with a string (docs/crm-next-core.md, « Hooks »)`);
    const seen = new Set();
    for (const [name, dynamic] of reads) {
      const shown = dynamic ? name + '<…>' : name;
      if (seen.has(shown) || covered(name, dynamic)) continue;
      seen.add(shown);
      problems.push(`${rel}: reads the hook ${shown}, missing from « Hooks (#1297) » in docs/crm-next-core.md`);
    }
  }
  return problems.sort();
}

test('every hook a core or module file reads is described in the hook reference (#1297)', () => {
  expect(hookProblems()).toEqual([]);
});

test('the hook check catches a hook missing from the reference and a hook read by a computed name', () => {
  const sources = new Map(texts);
  sources.set('format.js', texts.get('format.js') + "\nwindow.CrmNextHooks.get('probeHook');window.CrmNextHooks?.get('probePrefix:'+id);window.CrmNextHooks.get(name);");
  expect(hookProblems(sources)).toEqual([
    'format.js: reads a hook through a computed name; name it with a string (docs/crm-next-core.md, « Hooks »)',
    'format.js: reads the hook probeHook, missing from « Hooks (#1297) » in docs/crm-next-core.md',
    'format.js: reads the hook probePrefix:<…>, missing from « Hooks (#1297) » in docs/crm-next-core.md',
  ]);
  const document = fs.readFileSync(hookDocument, 'utf8');
  expect(hookProblems(texts, document.replace(/^\| `usersDirectory` .*\n/m, ''))).toEqual(
    presentModules.has('users') ? ['user-host.js: reads the hook usersDirectory, missing from « Hooks (#1297) » in docs/crm-next-core.md'] : []);
  expect(hookProblems(texts, 'no table')).toEqual(['docs/crm-next-core.md has no « Hooks (#1297) » table: every hook the core reads is described there']);
});

test('Triplan words in core files never increase (vocabulary ratchet)', () => {
  const pattern = new RegExp(manifest.vocabulary.pattern, 'gi');
  const counts = Object.fromEntries(Object.keys(manifest.vocabulary.counts).map(name => [name, (fs.readFileSync(path.join(root, name), 'utf8').match(pattern) || []).length]));
  for (const [name, recorded] of Object.entries(manifest.vocabulary.counts)) expect({name, count: counts[name]}).toEqual({name, count: Math.min(counts[name], recorded)});
});

test('earlier global names in core and module files never increase (legacy-name ratchet, #1187, #1298)', () => {
  // Every core script and every script of a module in the bundle, listed or not: one that is not listed may name none.
  // The compatibility module itself is the exception.
  const pattern = new RegExp(manifest.legacyNames.pattern, 'g'), recorded = manifest.legacyNames.counts;
  const counted = group => group === 'core' || (presentModules.has(group) && group !== manifest.legacyNames.module);
  const scripts = [...owners].filter(([name, group]) => counted(group) && name.endsWith('.js') && present(name)).map(([name]) => name);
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

test('focus outlines in core and module sheets take the --focus colour or another token (#1589)', () => {
  const sheets = [...owners.keys()].filter(name => name.endsWith('.css') && !name.startsWith('assets/') && present(name));
  expect(sheets).toContain('styles.css');
  // A token's own fallback, var(--focus, #40a1b7), is not a fixed colour.
  const fixed = css => css.replace(/var\([^()]*\)/g, 'token').match(/outline(?:-color)?\s*:[^;}]*(?:#[0-9a-f]{3,8}\b|\b(?:rgb|hsl)a?\()/gi) || [];
  expect(sheets.flatMap(name => fixed(fs.readFileSync(path.join(root, name), 'utf8')).map(rule => `${name}: ${rule}`))).toEqual([]);
  expect(fixed('a { outline: 3px solid #147782 } b { outline:2px solid var(--focus, #147782) } i { outline-color:rgb(0 0 0) }')).toHaveLength(2);
  const styles = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');
  expect(styles).toMatch(/:root \{[^}]*--focus: #[0-9a-f]{6};/);
  // The dark theme sets the token too, and its rules use it: a project's dark --focus must take effect.
  expect(styles).toMatch(/html\[data-theme="dark"\] \{[^}]*--focus:var\(--accent\);/);
  expect(styles.match(/html\[data-theme="dark"\][^{}]*:focus[^{}]*\{[^}]*outline[^}]*\}/g)).toEqual(['html[data-theme="dark"] :focus-visible { outline-color:var(--focus); }']);
});

// #1301: these colours are written once, as variables of styles.css; every other place uses the variable.
const THEMED = /(--crm-(?:chart-[1-6]|avatar-(?:surface|ink)|switch-on|tab-ring|tone-[a-z]+-(?:surface|ink)))\s*:\s*(#[0-9a-f]{6});/g;
const TONES = ['grey', 'green', 'amber', 'red', 'blue', 'cyan', 'violet', 'orange', 'teal'];

function handWrittenColours(files) {
  // Tones are checked by rule instead of by value: --danger and the tab groups share some of their colours.
  const themed = [...files.get('styles.css').matchAll(THEMED)].filter(([, name]) => !name.startsWith('--crm-tone-'));
  return [...files].flatMap(([file, text]) => {
    const sheet = file.endsWith('.css'), written = text.replace(THEMED, '').toLowerCase();
    // Only scripts draw charts; the last chart grey is also that of an empty list's symbol.
    const values = themed.filter(([, name, value]) => !(sheet && name.startsWith('--crm-chart-')) && written.includes(value)).map(([, name, value]) => `${file}: ${value} is var(${name})`);
    const labels = sheet ? [...written.replace(/\/\*[\s\S]*?\*\//g, '').replace(/var\([^()]*\)/g, 'token').matchAll(/([^{}]*\.status-cell\b[^{}]*)\{([^{}]*)\}/g)]
      .filter(([, , body]) => /#[0-9a-f]{3,8}\b|\b(?:rgb|hsl)a?\(/.test(body)).map(([, selector]) => `${file}: ${selector.trim()} has a fixed colour`) : [];
    return [...values, ...labels];
  });
}

test('charts, account avatar, switches, tabs and label tones take their colour from the theme variables (#1301)', () => {
  const names = [...owners].filter(([name, group]) => (group === 'core' || presentModules.has(group)) && /\.(?:css|js)$/.test(name) && !/^(?:assets|vendor\/table-export)\//.test(name) && present(name)).map(([name]) => name);
  const files = new Map(names.map(name => [name, fs.readFileSync(path.join(root, name), 'utf8')]));
  expect(handWrittenColours(files)).toEqual([]);

  const styles = files.get('styles.css'), defined = block => [...block.matchAll(THEMED)].map(([, name]) => name).sort();
  const tones = TONES.flatMap(tone => [`--crm-tone-${tone}-ink`, `--crm-tone-${tone}-surface`]);
  expect(defined(styles.match(/:root \{([^}]*)\}/)[1])).toEqual([...[1, 2, 3, 4, 5, 6].map(n => `--crm-chart-${n}`), '--crm-avatar-ink', '--crm-avatar-surface', '--crm-switch-on', '--crm-tab-ring', ...tones].sort());
  expect(defined(styles.match(/html\[data-theme="dark"\] \{([^}]*)\}/)[1])).toEqual(tones.sort());
  // Every tone has its neutral name, in both themes, and the select labels know it.
  const controls = files.get('controls.js').match(/tones=new Set\(\[([^\]]*)\]/)[1];
  for (const tone of TONES) {
    if (tone !== 'grey') expect(styles.match(new RegExp(`\\.status-cell:is\\(\\.${tone}[,)][^{}]*\\{ background:var\\(--crm-tone-${tone}-surface\\); color:var\\(--crm-tone-${tone}-ink\\); \\}`, 'g'))).toHaveLength(2);
    expect(controls).toContain(`'${tone}'`);
  }

  // The check itself catches a colour written by hand again.
  files.set('format.js', files.get('format.js') + "\nconst palette=['#278895','#657b8b'];");
  files.set('styles.css', styles + '\n.record-tab.current { box-shadow:0 0 0 1px #78B7BF; }\n.status-cell.probe { background:#e1f4e9; }\n.empty-symbol { color:#657b8b; }');
  expect(handWrittenColours(files)).toEqual([
    'styles.css: #78b7bf is var(--crm-tab-ring)',
    'styles.css: .status-cell.probe has a fixed colour',
    'format.js: #278895 is var(--crm-chart-1)',
    'format.js: #657b8b is var(--crm-chart-6)',
    'format.js: #278895 is var(--crm-switch-on)',
  ].sort((a, b) => names.indexOf(a.split(':')[0]) - names.indexOf(b.split(':')[0])));
});

test('no module but the compatibility module lists it in its uses (#1298)', () => {
  const [module, spec] = Object.entries(manifest.modules).find(([name]) => name !== manifest.legacyNames.module);
  const uses = spec.uses;
  spec.uses = [...(uses || []), manifest.legacyNames.module];
  try {
    expect(violations(new Map(texts))).toContainEqual(`core-manifest.json: module ${module} lists ${manifest.legacyNames.module} in its uses`);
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
