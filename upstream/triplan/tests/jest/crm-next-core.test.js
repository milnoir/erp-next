// CRM Next shared core (#1017): core files reach only the core; a module reaches the core, itself and the
// modules it declares. The same rules run in scripts/build-crm-next.py --check. See docs/crm-next-core.md.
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

const scripts = [
  ...fs.readdirSync(root).filter(name => name.endsWith('.js')),
  ...fs.readdirSync(path.join(root, 'vendor')).filter(name => name.endsWith('.js')).map(name => 'vendor/' + name),
];
const texts = new Map(scripts.map(rel => [rel, fs.readFileSync(path.join(root, rel), 'utf8')]));

function violations(sources = texts) {
  const defined = new Map();
  for (const [rel, text] of sources) {
    for (const match of text.matchAll(DEFINITION)) {
      const name = match[1] || match[2];
      if (name.length > 5 && !(manifest.ignoredGlobals || []).includes(name)) defined.set(name, new Set([...(defined.get(name) || []), owner(rel)]));
    }
  }
  const problems = [];
  for (const [rel, text] of sources) {
    const group = owner(rel);
    if (group === 'triplan') continue;
    const allowed = reachable(group);
    text.split('\n').forEach((line, index) => {
      for (const word of new Set(line.match(/[A-Za-z_]\w{5,}/g) || [])) {
        const groups = defined.get(word);
        if (groups && ![...groups].some(g => allowed.has(g))) problems.push(`${rel}:${index + 1}: ${group} file references ${word} (${[...groups].join('/')})`);
      }
      for (const [, name] of line.matchAll(FILE_REFERENCE)) {
        if (fs.existsSync(path.join(root, name)) && fs.statSync(path.join(root, name)).isFile() && !allowed.has(owner(name))) problems.push(`${rel}:${index + 1}: ${group} file loads ${name} (${owner(name)})`);
      }
    });
  }
  return problems;
}

test('every file the core manifest lists exists, and modules only use declared modules', () => {
  const listed = [...owners.keys()].filter(name => !fs.existsSync(path.join(root, name)));
  expect(listed).toEqual([]);
  for (const spec of Object.values(manifest.modules)) for (const used of spec.uses || []) expect(Object.keys(manifest.modules)).toContain(used);
});

test('no core or module file reaches a Triplan global or file, or an undeclared module', () => {
  expect(violations()).toEqual([]);
});

test('the check catches a core file that names a Triplan global or loads a Triplan file', () => {
  const sources = new Map(texts);
  sources.set('format.js', texts.get('format.js') + "\nwindow.PrototypeLeadDetails.tone('x');loadScript('loyalty.js');");
  expect(violations(sources)).toEqual([
    expect.stringMatching(/^format\.js:\d+: core file references PrototypeLeadDetails \(triplan\)$/),
    expect.stringMatching(/^format\.js:\d+: core file loads loyalty\.js \(triplan\)$/),
  ]);
});

test('Triplan words in core files never increase (vocabulary ratchet)', () => {
  const pattern = new RegExp(manifest.vocabulary.pattern, 'gi');
  const counts = Object.fromEntries(Object.keys(manifest.vocabulary.counts).map(name => [name, (fs.readFileSync(path.join(root, name), 'utf8').match(pattern) || []).length]));
  for (const [name, recorded] of Object.entries(manifest.vocabulary.counts)) expect({name, count: counts[name]}).toEqual({name, count: Math.min(counts[name], recorded)});
});
