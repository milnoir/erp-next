#!/usr/bin/env node
/* CRM Next files of this project: the shared core and the generic modules, copied byte for byte from Triplan
   CRM through ERP Next (its mirror upstream/triplan/). No dependencies. Never edit the copied files here: a
   change goes to Triplan CRM first, then reaches ERP Next by its sync and this project by `assemble`.

   node scripts/crm-next.mjs assemble --source <erp-next checkout> [--modules a,b] [--target .] [--dry-run] [--force]
       Copies the core, the chosen modules and the modules they use, with the portable tooling, fixtures and tests
       of Triplan's tests/crm-next-portable.json whose modules are all copied. Writes the project's shell
       (assets/crm-next/index.html: Triplan's core shell.html with the chosen modules' lines, placed as in
       Triplan's own shell, and the project's app.css and app.js), stamps the bundle, writes the PHP boundary
       check's class baseline (module classes the project's code names but did not copy) and crm-next.lock.json.
       Without --modules: the modules of the existing lock. Files the lock owned and the new selection drops are
       removed. « menus » is always included (the core draws navigation from it).
   node scripts/crm-next.mjs stamp [--target .]
       Writes assets/crm-next/bundle-manifest.json {assetVersion}, after any change under assets/crm-next/
       (app.js, app.css or the project's own files there).
   node scripts/crm-next.mjs check [--target .]
       Every locked file and the shell are unchanged and the bundle stamp is current.
   node scripts/crm-next.mjs modules --source <erp-next checkout>
       Lists the modules and what each uses. */
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative, resolve, sep } from 'node:path';

const LOCK = 'crm-next.lock.json';
const BUNDLE = 'assets/crm-next/';
const PHP = 'includes/CrmNext/';
const FRONT_MANIFEST = `${BUNDLE}core-manifest.json`;
const PHP_MANIFEST = `${PHP}manifest.json`;
/** What another CRM Next application copies besides the core and modules (Triplan #1096). */
const PORTABLE = 'tests/crm-next-portable.json';
const ALWAYS_MODULES = ['menus'];
/** ERP Next catalogue ids (modules.json) that differ from the manifests' names; « core » is always copied. */
const ALIASES = { personal: 'personal-pages' };
/** The project's shell, composed from the core shell; Triplan's own lines there map to the project's files. */
const SHELL = `${BUNDLE}index.html`;
const CORE_SHELL = 'shell.html';
const PROJECT_LINES = { 'triplan.css': 'app.css', 'app.js': 'app.js' };
/** PHPUnit tests that need modules their code does not name, until Triplan's portable list names them. */
const PHPUNIT_NEEDS = { 'tests/phpunit/CrmNext/LocaleTest.php': ['tasks'] };
/** Where Triplan's PHP boundary check (scripts/check-crm-next-php.js and its Jest test) reads its class baseline. */
const CLASS_BASELINE = 'tests/jest/fixtures/crm-next-php-class-baseline.json';
/** Text files are hashed with LF line endings, as Triplan's build-crm-next.py does. */
const TEXT = new Set(['.js', '.css', '.html', '.json', '.svg', '.txt', '.md', '.map']);
/** The ERP Next mirror keeps Git control files under a « .mirror » suffix (scripts/sync-from-triplan.mjs). */
const CONTROL_FILES = new Set(['.gitignore', '.gitattributes', '.gitmodules']);
const MIRROR_SUFFIX = '.mirror';

const args = process.argv.slice(2);
const command = args[0];
const option = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const fail = (message) => { console.error(`✗ ${message}`); process.exit(1); };
const target = resolve(option('--target') ?? '.');
const sha256 = (buffer) => createHash('sha256').update(buffer).digest('hex');
const posix = (path) => path.split(sep).join('/');
const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'));
const walk = (dir) => readdirSync(dir, { withFileTypes: true })
  .flatMap((entry) => entry.isDirectory() ? walk(join(dir, entry.name)) : [join(dir, entry.name)]);
const baseName = (path) => path.split('/').pop();
const mirrorName = (path) => CONTROL_FILES.has(baseName(path)) ? path + MIRROR_SUFFIX : path;
const sourceName = (path) => path.endsWith(MIRROR_SUFFIX) && CONTROL_FILES.has(baseName(path.slice(0, -MIRROR_SUFFIX.length)))
  ? path.slice(0, -MIRROR_SUFFIX.length) : path;
const lf = (text) => text.replace(/\r\n/g, '\n');

function source() {
  const dir = option('--source');
  if (!dir) fail('--source <erp-next checkout> is required.');
  const root = resolve(dir);
  const mirror = join(root, 'upstream', 'triplan');
  if (!existsSync(join(mirror, FRONT_MANIFEST)) || !existsSync(join(mirror, PHP_MANIFEST))) {
    fail(`${root} is not an ERP Next checkout with CRM Next in upstream/triplan/.`);
  }
  if (!existsSync(join(mirror, PORTABLE))) fail(`${root} has no ${PORTABLE} in its mirror: update ERP Next.`);
  const sync = readJson(join(root, 'sync', 'triplan.lock.json'));
  let commit = 'unknown';
  try { commit = execFileSync('git', ['-C', root, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(); } catch { /* not a Git checkout */ }
  return {
    root, mirror, sync, commit,
    front: readJson(join(mirror, FRONT_MANIFEST)), php: readJson(join(mirror, PHP_MANIFEST)), portable: readJson(join(mirror, PORTABLE)),
  };
}

/** Module names of both manifests with what each uses (front end and PHP together). */
function catalogue({ front, php }) {
  const modules = {};
  for (const [name, entry] of Object.entries(front.modules)) modules[name] = { uses: new Set(entry.uses), front: entry.files, php: null, files: [] };
  for (const [name, entry] of Object.entries(php.modules)) {
    modules[name] ??= { uses: new Set(), front: [], php: null, files: [] };
    entry.uses.forEach((use) => modules[name].uses.add(use));
    modules[name].php = entry.folder;
    modules[name].files = entry.files ?? [];
  }
  return modules;
}

function resolveModules(requested, modules) {
  const unknown = [];
  const chosen = new Set();
  const add = (name) => {
    if (chosen.has(name)) return;
    chosen.add(name);
    modules[name].uses.forEach(add);
  };
  for (const raw of [...ALWAYS_MODULES, ...requested]) {
    const name = ALIASES[raw] ?? raw;
    if (name === 'core') continue;
    if (modules[name]) add(name); else unknown.push(raw);
  }
  return { chosen: [...chosen].sort(), unknown };
}

function files(src, chosen, modules) {
  const { portable } = src;
  const list = new Set([FRONT_MANIFEST, PHP_MANIFEST]);
  const addPath = (path) => {
    if (!path.endsWith('/')) return list.add(path);
    const dir = join(src.mirror, path);
    if (!existsSync(dir)) fail(`${path} is listed by Triplan but missing from the mirror.`);
    walk(dir).forEach((file) => list.add(sourceName(posix(relative(src.mirror, file)))));
  };
  src.front.core.forEach((file) => addPath(BUNDLE + file));
  addPath(PHP + src.php.core);
  for (const name of chosen) {
    modules[name].front.forEach((file) => addPath(BUNDLE + file));
    if (modules[name].php) addPath(PHP + modules[name].php);
    modules[name].files.forEach(addPath);
  }
  // Portable tooling and tests (Triplan #1096): each test names the modules it needs beyond the core.
  [...portable.docs, ...portable.tooling, portable.jest.setup, ...portable.phpunit].forEach(addPath);
  for (const [module, fixtures] of Object.entries(portable.fixtures)) if (chosen.includes(module)) fixtures.forEach(addPath);
  for (const [test, needs] of [...Object.entries(portable.jest.suites), ...Object.entries(portable.python)]) {
    if (needs.every((name) => chosen.includes(name))) addPath(test);
  }
  // The PHPUnit list names no modules: a test that uses a module's classes (CrmNext\Modules\<Folder>\) needs it.
  const byNamespace = Object.fromEntries(Object.entries(modules)
    .map(([name, entry]) => [entry.php?.match(/^Modules\/(\w+)\/$/)?.[1], name]).filter(([folder]) => folder));
  for (const file of [...list]) {
    if (!file.endsWith('.php') || !portable.phpunit.some((path) => path.endsWith('/') && file.startsWith(path))) continue;
    const used = [...readFileSync(join(src.mirror, file), 'utf8').matchAll(/CrmNext\\Modules\\(\w+)\\/g)].map((match) => byNamespace[match[1]]);
    if ([...used, ...(PHPUNIT_NEEDS[file] ?? [])].some((name) => !name || !chosen.includes(name))) list.delete(file);
  }
  return [...list].sort();
}

/**
 * The project's own code names some module classes behind class_exists() (includes/App/). Classes of generic
 * modules it did not copy go to the PHP boundary check's baseline; any other unknown class stays an error.
 */
function classBaseline(chosen, modules) {
  const checker = join(target, 'scripts', 'check-crm-next-php.js');
  const path = join(target, CLASS_BASELINE);
  if (!existsSync(checker)) return 0;
  const absent = Object.entries(modules).filter(([name, entry]) => entry.php && !chosen.includes(name))
    .map(([, entry]) => `CrmNext\\${entry.php.replaceAll('/', '\\')}`);
  const { problems } = createRequire(import.meta.url)(checker).run({ root: target, baseline: '' });
  const unresolved = [...new Set(problems.map((line) => line.match(/^(.+?):\d+: unknown class (\S+)/))
    .filter((match) => match && absent.some((prefix) => match[2].startsWith(prefix))).map((match) => `${match[1]}: ${match[2]}`))].sort();
  if (unresolved.length) {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, `${JSON.stringify({
      $comment: 'Written by scripts/crm-next.mjs assemble: classes of generic CRM Next modules this project did not copy, named by its own code behind class_exists(). Run assemble again after changing that code or the modules.',
      unresolved,
    }, null, 2)}\n`);
  } else rmSync(path, { force: true });
  return unresolved.length;
}

/** The module (or 'core') owning a bundle file of the front-end manifest; null for Triplan's own files. */
function owner(front, file) {
  if (front.core.includes(file)) return 'core';
  for (const [name, entry] of Object.entries(front.modules)) {
    if (entry.files.some((owned) => owned === file || (owned.endsWith('/') && file.startsWith(owned)))) return name;
  }
  return null;
}

/**
 * Triplan composes its index.html as the core shell.html with lines added after core lines of its head
 * (docs/crm-next-core.md, « Application contract »). The project's shell adds the same lines for the chosen modules
 * only; Triplan's stylesheet becomes the project's app.css and app.js stays the application's entry. The rest of
 * the core shell (body, renderer tokens, core lines) is unchanged.
 */
function composeShell(src, chosen) {
  const shellLines = lf(readFileSync(join(src.mirror, BUNDLE, CORE_SHELL), 'utf8')).split('\n');
  const triplan = lf(readFileSync(join(src.mirror, BUNDLE, 'index.html'), 'utf8'));
  const after = new Map();
  let anchor = null;
  for (const line of triplan.slice(0, triplan.indexOf('</head>')).split('\n')) {
    if (shellLines.includes(line)) { anchor = line; continue; }
    const file = line.match(/^\s*<(?:script defer src|link rel="stylesheet" href)="([^"]+)"/)?.[1];
    if (!file || !anchor) continue;
    const module = owner(src.front, file);
    let added = null;
    if (PROJECT_LINES[file]) added = line.replace(`"${file}"`, `"${PROJECT_LINES[file]}"`);
    else if (module && module !== 'core' && chosen.includes(module)) added = line;
    if (added) after.set(anchor, [...(after.get(anchor) ?? []), added]);
  }
  for (const line of after.keys()) {
    if (shellLines.filter((candidate) => candidate === line).length !== 1) fail(`The core shell line « ${line.trim()} » is not unique: update scripts/crm-next.mjs.`);
  }
  const added = [...after.values()].flat();
  for (const name of Object.values(PROJECT_LINES)) {
    if (!added.some((line) => line.includes(`"${name}"`))) fail(`Triplan's shell no longer has the line that ${name} takes: update scripts/crm-next.mjs.`);
  }
  return shellLines.flatMap((line) => [line, ...(after.get(line) ?? [])]).join('\n');
}

function bundleVersion(root) {
  const bundle = join(root, BUNDLE);
  const digest = createHash('sha256');
  const paths = walk(bundle).map((file) => posix(relative(bundle, file))).filter((rel) => rel !== 'bundle-manifest.json').sort();
  for (const rel of paths) {
    digest.update(Buffer.from(`${rel}\0`));
    let content = readFileSync(join(bundle, rel));
    const dot = rel.lastIndexOf('.');
    if (TEXT.has(dot >= 0 ? rel.slice(dot) : '')) content = Buffer.from(content.toString('latin1').replace(/\r\n/g, '\n'), 'latin1');
    digest.update(Buffer.concat([content, Buffer.from('\0')]));
  }
  return digest.digest('hex').slice(0, 20);
}

function stamp(root) {
  const version = bundleVersion(root);
  writeFileSync(join(root, BUNDLE, 'bundle-manifest.json'), `${JSON.stringify({ assetVersion: version }, null, 2)}\n`);
  return version;
}

function assemble() {
  const src = source();
  const modules = catalogue(src);
  const lockPath = join(target, LOCK);
  const previous = existsSync(lockPath) ? readJson(lockPath) : null;
  const list = option('--modules');
  const requested = list !== undefined ? list.split(',').map((name) => name.trim()).filter(Boolean) : previous?.requested ?? [];
  const { chosen, unknown } = resolveModules(requested, modules);
  const wanted = files(src, chosen, modules);
  const force = args.includes('--force');

  const problems = [];
  const copies = [];
  for (const rel of wanted) {
    const buffer = readFileSync(join(src.mirror, mirrorName(rel)));
    const hash = sha256(buffer);
    const expected = src.sync.mirror?.[rel];
    if (expected && expected !== hash) problems.push(`${rel}: the ERP Next mirror differs from its sync lock (never edit upstream/triplan/).`);
    const destination = join(target, rel);
    if (existsSync(destination)) {
      const current = sha256(readFileSync(destination));
      const owned = previous?.files?.[rel];
      if (current !== hash && (owned ? current !== owned : true) && !force) {
        problems.push(`${rel}: ${owned ? 'changed in this project' : 'exists and is not a CRM Next copy'} (--force replaces it).`);
      }
    }
    copies.push({ rel, buffer, hash });
  }
  const dropped = Object.keys(previous?.files ?? {}).filter((rel) => !wanted.includes(rel));
  for (const rel of dropped) {
    const path = join(target, rel);
    if (existsSync(path) && sha256(readFileSync(path)) !== previous.files[rel] && !force) problems.push(`${rel}: no longer selected but changed in this project (--force removes it).`);
  }
  const shell = Buffer.from(composeShell(src, chosen));
  const shellPath = join(target, SHELL);
  if (existsSync(shellPath) && !force) {
    const current = sha256(readFileSync(shellPath));
    if (current !== sha256(shell) && current !== previous?.generated?.[SHELL]) problems.push(`${SHELL}: changed in this project (--force replaces it).`);
  }
  if (problems.length) fail(`Nothing written:\n  - ${problems.join('\n  - ')}`);

  if (unknown.length) console.warn(`! Not in CRM Next yet, skipped: ${unknown.join(', ')}.`);
  for (const name of Object.values(PROJECT_LINES)) {
    if (!existsSync(join(target, BUNDLE, name))) console.warn(`! ${BUNDLE}${name} is missing: the shell loads it (the ERP Next kit has one).`);
  }
  if (args.includes('--dry-run')) {
    console.log(`Would copy ${copies.length} files (modules: ${chosen.join(', ')}), write ${SHELL} and remove ${dropped.length} in ${target}.`);
    return;
  }
  for (const { rel, buffer } of copies) {
    const path = join(target, rel);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, buffer);
  }
  for (const rel of dropped) rmSync(join(target, rel), { force: true });
  mkdirSync(dirname(shellPath), { recursive: true });
  writeFileSync(shellPath, shell);
  const version = stamp(target);
  const baseline = classBaseline(chosen, modules);
  if (baseline) console.log(`✓ ${CLASS_BASELINE}: ${baseline} references to modules not copied.`);
  const lock = {
    $comment: 'Written by scripts/crm-next.mjs. CRM Next files copied byte for byte from Triplan CRM through ERP Next, and the shell composed from them: never edit them here.',
    erpNext: { commit: src.commit },
    triplan: { repository: src.sync.repository, commit: src.sync.commit },
    requested,
    modules: chosen,
    assetVersion: version,
    files: Object.fromEntries(copies.map(({ rel, hash }) => [rel, hash])),
    generated: { [SHELL]: sha256(shell) },
  };
  writeFileSync(lockPath, `${JSON.stringify(lock, null, 2)}\n`);
  console.log(`✓ CRM Next: ${copies.length} files and the shell, modules ${chosen.join(', ')}${dropped.length ? `, ${dropped.length} removed` : ''}; Triplan ${src.sync.commit.slice(0, 7)}.`);
}

function check() {
  const lockPath = join(target, LOCK);
  if (!existsSync(lockPath)) fail(`${LOCK} is missing: run « node scripts/crm-next.mjs assemble ».`);
  const lock = readJson(lockPath);
  const problems = [];
  for (const [rel, hash] of Object.entries({ ...lock.files, ...lock.generated })) {
    const path = join(target, rel);
    if (!existsSync(path)) problems.push(`${rel}: missing`);
    else if (sha256(readFileSync(path)) !== hash) problems.push(`${rel}: changed (CRM Next files are never edited in the project)`);
  }
  let stamped = '';
  try { stamped = readJson(join(target, BUNDLE, 'bundle-manifest.json')).assetVersion; } catch { /* reported below */ }
  if (stamped !== bundleVersion(target)) problems.push(`${BUNDLE}bundle-manifest.json: stale; run « node scripts/crm-next.mjs stamp »`);
  if (problems.length) fail(`CRM Next check:\n  - ${problems.join('\n  - ')}`);
  console.log(`✓ CRM Next: ${Object.keys(lock.files).length} files and the shell unchanged (modules ${lock.modules.join(', ')}), bundle stamp current.`);
}

if (command === 'assemble') assemble();
else if (command === 'stamp') console.log(`✓ assetVersion ${stamp(target)}`);
else if (command === 'check') check();
else if (command === 'modules') {
  for (const [name, entry] of Object.entries(catalogue(source()))) {
    console.log(`${name}${entry.uses.size ? ` (uses ${[...entry.uses].join(', ')})` : ''}${entry.php ? '' : ' [front end only]'}`);
  }
} else {
  fail('Usage: node scripts/crm-next.mjs assemble|stamp|check|modules [options]; see the header of this file.');
}
