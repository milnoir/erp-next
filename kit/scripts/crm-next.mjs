#!/usr/bin/env node
/* CRM Next files of this project: the shared core and the generic modules, copied byte for byte from Triplan
   CRM through ERP Next (its mirror upstream/triplan/). No dependencies. Never edit the copied files here: a
   change goes to Triplan CRM first, then reaches ERP Next by its sync and this project by `assemble`.

   node scripts/crm-next.mjs assemble --source <erp-next checkout> [--modules a,b] [--target .] [--dry-run] [--force]
       Copies the core, the chosen modules and the modules they use, with Triplan's Jest suites that test only
       those files, then stamps the bundle and writes crm-next.lock.json. Without --modules: the modules of the existing lock. Files the lock owned and the new
       selection drops are removed. « menus » is always included (the core draws navigation from it).
   node scripts/crm-next.mjs stamp [--target .]
       Writes assets/crm-next/bundle-manifest.json {assetVersion}, after any change under assets/crm-next/.
   node scripts/crm-next.mjs check [--target .]
       Every locked file is unchanged and the bundle stamp is current.
   node scripts/crm-next.mjs modules --source <erp-next checkout>
       Lists the modules and what each uses. */
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';

const LOCK = 'crm-next.lock.json';
const BUNDLE = 'assets/crm-next/';
const PHP = 'includes/CrmNext/';
const FRONT_MANIFEST = `${BUNDLE}core-manifest.json`;
const PHP_MANIFEST = `${PHP}manifest.json`;
/** Copied whatever the selection. */
const ALWAYS_FILES = [FRONT_MANIFEST, PHP_MANIFEST, 'docs/crm-next-core.md', 'docs/crm-next-protocol.md'];
const ALWAYS_MODULES = ['menus'];
/** Files a module needs outside its manifest entry. */
const MODULE_FILES = { menus: ['assets/data/menu-icons.json'] };
/** ERP Next catalogue ids (modules.json) that differ from the manifests' names; « core » is always copied. */
const ALIASES = { personal: 'personal-pages' };
/**
 * Triplan's CRM Next Jest suites that load only core and module files (ERP Next phase 5 review of Triplan
 * eb5425d). A suite is copied when every module whose files it names is copied. The other CRM Next suites read
 * Triplan files; Triplan issue #1096 makes more of them portable.
 */
const PORTABLE_TESTS = ['account-menu', 'comments', 'controls', 'create-wizards', 'dashboard-charts', 'dashboard-layout',
  'dashboard-motion', 'device-preview', 'format', 'layout', 'live-rich-editor', 'media-crop', 'media-library', 'menu-editor',
  'menu-nav', 'personal-pages', 'profile-avatar', 'record-editor', 'responsive-workspace', 'rich-editor-start',
  'rich-image-policy', 'row-context-menu', 'tabs', 'task-capacity', 'task-center', 'task-create', 'task-editing', 'task-page',
  'task-types-page', 'tasks', 'users', 'users-page', 'workspace-actions', 'workspace-preferences']
  .map((name) => `tests/jest/crm-next-${name}.test.js`);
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

function source() {
  const dir = option('--source');
  if (!dir) fail('--source <erp-next checkout> is required.');
  const root = resolve(dir);
  const mirror = join(root, 'upstream', 'triplan');
  if (!existsSync(join(mirror, FRONT_MANIFEST)) || !existsSync(join(mirror, PHP_MANIFEST))) {
    fail(`${root} is not an ERP Next checkout with CRM Next in upstream/triplan/.`);
  }
  const sync = readJson(join(root, 'sync', 'triplan.lock.json'));
  let commit = 'unknown';
  try { commit = execFileSync('git', ['-C', root, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(); } catch { /* not a Git checkout */ }
  return { root, mirror, sync, commit, front: readJson(join(mirror, FRONT_MANIFEST)), php: readJson(join(mirror, PHP_MANIFEST)) };
}

/** Module names of both manifests with what each uses (front end and PHP together). */
function catalogue({ front, php }) {
  const modules = {};
  for (const [name, entry] of Object.entries(front.modules)) modules[name] = { uses: new Set(entry.uses), front: entry.files, php: null };
  for (const [name, entry] of Object.entries(php.modules)) {
    modules[name] ??= { uses: new Set(), front: [], php: null };
    entry.uses.forEach((use) => modules[name].uses.add(use));
    modules[name].php = entry.folder;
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
  const list = new Set(ALWAYS_FILES);
  const addPath = (path) => {
    if (!path.endsWith('/')) return list.add(path);
    const dir = join(src.mirror, path);
    if (!existsSync(dir)) fail(`${path} is listed in a manifest but missing from the mirror.`);
    walk(dir).forEach((file) => list.add(sourceName(posix(relative(src.mirror, file)))));
  };
  src.front.core.forEach((file) => addPath(BUNDLE + file));
  addPath(PHP + src.php.core);
  for (const name of chosen) {
    modules[name].front.forEach((file) => addPath(BUNDLE + file));
    if (modules[name].php) addPath(PHP + modules[name].php);
    (MODULE_FILES[name] ?? []).forEach(addPath);
  }
  // A suite names a module file as a quoted path ending ('tasks.js', '…/vendor/rich-editor.js').
  const named = (text, file) => new RegExp(`['"\`/]${file.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}['"\`]`).test(text);
  for (const suite of PORTABLE_TESTS) {
    const text = readFileSync(join(src.mirror, suite), 'utf8');
    const needs = Object.entries(modules)
      .filter(([, entry]) => entry.front.some((file) => !file.endsWith('/') && named(text, file)))
      .map(([name]) => name);
    if (needs.every((name) => chosen.includes(name))) list.add(suite);
  }
  return [...list].sort();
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
  if (problems.length) fail(`Nothing written:\n  - ${problems.join('\n  - ')}`);

  if (unknown.length) console.warn(`! Not in CRM Next yet, skipped: ${unknown.join(', ')}.`);
  if (args.includes('--dry-run')) {
    console.log(`Would copy ${copies.length} files (modules: ${chosen.join(', ')}) and remove ${dropped.length} to ${target}.`);
    return;
  }
  for (const { rel, buffer } of copies) {
    const path = join(target, rel);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, buffer);
  }
  for (const rel of dropped) rmSync(join(target, rel), { force: true });
  const version = stamp(target);
  const lock = {
    $comment: 'Written by scripts/crm-next.mjs. CRM Next files copied byte for byte from Triplan CRM through ERP Next: never edit them here.',
    erpNext: { commit: src.commit },
    triplan: { repository: src.sync.repository, commit: src.sync.commit },
    requested,
    modules: chosen,
    assetVersion: version,
    files: Object.fromEntries(copies.map(({ rel, hash }) => [rel, hash])),
  };
  writeFileSync(lockPath, `${JSON.stringify(lock, null, 2)}\n`);
  console.log(`✓ CRM Next: ${copies.length} files, modules ${chosen.join(', ')}${dropped.length ? `, ${dropped.length} removed` : ''}; Triplan ${src.sync.commit.slice(0, 7)}.`);
}

function check() {
  const lockPath = join(target, LOCK);
  if (!existsSync(lockPath)) fail(`${LOCK} is missing: run « node scripts/crm-next.mjs assemble ».`);
  const lock = readJson(lockPath);
  const problems = [];
  for (const [rel, hash] of Object.entries(lock.files)) {
    const path = join(target, rel);
    if (!existsSync(path)) problems.push(`${rel}: missing`);
    else if (sha256(readFileSync(path)) !== hash) problems.push(`${rel}: changed (CRM Next files are never edited in the project)`);
  }
  let stamped = '';
  try { stamped = readJson(join(target, BUNDLE, 'bundle-manifest.json')).assetVersion; } catch { /* reported below */ }
  if (stamped !== bundleVersion(target)) problems.push(`${BUNDLE}bundle-manifest.json: stale; run « node scripts/crm-next.mjs stamp »`);
  if (problems.length) fail(`CRM Next check:\n  - ${problems.join('\n  - ')}`);
  console.log(`✓ CRM Next: ${Object.keys(lock.files).length} files unchanged (modules ${lock.modules.join(', ')}), bundle stamp current.`);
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
