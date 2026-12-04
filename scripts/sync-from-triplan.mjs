#!/usr/bin/env node
/* Pull ERP Next's shared files from Triplan CRM. No dependencies; needs git.

   node scripts/sync-from-triplan.mjs              refresh the mirror and the kit copies, report stale kit files
   node scripts/sync-from-triplan.mjs --check      change nothing; exit 1 if anything is out of date
   node scripts/sync-from-triplan.mjs --reconciled kit/docs/CONTEXT.md   record that a derived kit file
                                                   was reviewed against the current Triplan sources
   node scripts/sync-from-triplan.mjs --reconciled-all

   Options: --repo <path to a triplan-crm clone> (or TRIPLAN_REPO), --ref <git ref>, --offline (no fetch).
   What is synced and how is declared in sync/triplan.json; see sync/README.md. */
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const manifestPath = join(root, 'sync', 'triplan.json');
const lockPath = join(root, 'sync', 'triplan.lock.json');
const mirrorRoot = join(root, 'upstream', 'triplan');

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const option = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const check = flag('--check');
const offline = flag('--offline');
const reconciled = option('--reconciled');
const reconcileAll = flag('--reconciled-all');

const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
const lock = existsSync(lockPath) ? JSON.parse(readFileSync(lockPath, 'utf8')) : { derived: {}, generated: [] };
lock.derived ??= {};
lock.generated ??= [];

const sha = (buffer) => createHash('sha256').update(buffer).digest('hex');
const posix = (path) => path.split(sep).join('/');
const isText = (buffer) => !buffer.includes(0);
const fail = (message) => { console.error(`✗ ${message}`); process.exit(2); };

function git(cwd, gitArgs, encoding = 'utf8') {
  const tls = process.platform === 'win32' ? ['-c', 'http.sslBackend=schannel'] : [];
  return execFileSync('git', [...tls, ...gitArgs], { cwd, encoding, maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'pipe'] });
}

// 1. Find a Triplan clone and the commit to read.
function resolveSource() {
  const { branch, url, localCandidates = [] } = manifest.source;
  const explicit = option('--repo') || process.env.TRIPLAN_REPO;
  const candidates = explicit ? [resolve(explicit)] : localCandidates.map((path) => resolve(root, path));
  for (const dir of candidates) {
    if (!existsSync(dir)) continue;
    let remote = '';
    try { remote = git(dir, ['remote', 'get-url', 'origin']).trim(); } catch { continue; }
    if (!/triplan-crm/i.test(remote)) continue;
    if (!offline) git(dir, ['fetch', '--quiet', 'origin', branch]);
    return { dir, ref: option('--ref') || `origin/${branch}`, where: dir };
  }
  if (explicit) fail(`${explicit} is not a clone of ${manifest.source.repository}.`);
  const cache = join(root, '.sync-cache', 'triplan-crm.git');
  if (!existsSync(cache)) {
    if (offline) fail('No local Triplan clone and --offline was given.');
    mkdirSync(dirname(cache), { recursive: true });
    git(root, ['clone', '--quiet', '--bare', '--filter=blob:none', url, cache]);
  } else if (!offline) {
    git(cache, ['fetch', '--quiet', 'origin', `+refs/heads/${branch}:refs/heads/${branch}`]);
  }
  return { dir: cache, ref: option('--ref') || branch, where: `${url} (cached in .sync-cache/)` };
}

const source = resolveSource();
const commit = git(source.dir, ['rev-parse', `${source.ref}^{commit}`]).trim();
const files = git(source.dir, ['ls-tree', '-r', '-z', '--name-only', commit]).split('\0').filter(Boolean);
const blobs = new Map();
const blob = (path) => {
  if (!blobs.has(path)) blobs.set(path, git(source.dir, ['show', `${commit}:${path}`], 'buffer'));
  return blobs.get(path);
};

const globToRegex = (pattern) => new RegExp(`^${pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*\*/g, '\u0000').replace(/\*/g, '[^/]*').replace(/\u0000/g, '.*')}$`);
const mirrorPatterns = manifest.mirror.map(globToRegex);
const mirrored = files.filter((path) => mirrorPatterns.some((regex) => regex.test(path)));

// --reconciled: record the current source hashes of derived kit files, then stop.
if (reconciled || reconcileAll) {
  const targets = reconcileAll ? manifest.derived : manifest.derived.filter((entry) => entry.kit === posix(reconciled));
  if (!targets.length) fail(`${reconciled} is not a derived kit file in sync/triplan.json.`);
  for (const entry of targets) {
    if (!existsSync(join(root, entry.kit))) fail(`${entry.kit} does not exist yet: write it before marking it reconciled.`);
    lock.derived[entry.kit] = Object.fromEntries(entry.from.map((path) => [path, sha(blob(path))]));
    console.log(`✓ ${entry.kit} reconciled with Triplan ${commit.slice(0, 7)}`);
  }
  writeFileSync(lockPath, `${JSON.stringify(lock, null, 2)}\n`);
  process.exit(0);
}

const changes = { mirror: [], kit: [], removed: [] };
const writeIfChanged = (target, buffer, bucket) => {
  const path = join(root, target);
  if (existsSync(path) && sha(readFileSync(path)) === sha(buffer)) return;
  bucket.push(target);
  if (check) return;
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, buffer);
};
const walk = (dir) => existsSync(dir)
  ? readdirSync(dir, { withFileTypes: true }).flatMap((entry) => entry.isDirectory() ? walk(join(dir, entry.name)) : [join(dir, entry.name)])
  : [];

// 2. Mirror: a verbatim copy of every Triplan file the kit depends on.
// Git control files keep a ".mirror" suffix: under their own name, Git here would apply Triplan's
// rules to the mirror (Triplan's ".gitignore" ignores "vendor/", which dropped CRM Next's vendor files).
const CONTROL_FILES = new Set(['.gitignore', '.gitattributes', '.gitmodules']);
const MIRROR_SUFFIX = '.mirror';
const baseName = (path) => path.split('/').pop();
const mirrorName = (path) => CONTROL_FILES.has(baseName(path)) ? path + MIRROR_SUFFIX : path;
const sourceName = (path) => path.endsWith(MIRROR_SUFFIX) && CONTROL_FILES.has(baseName(path.slice(0, -MIRROR_SUFFIX.length)))
  ? path.slice(0, -MIRROR_SUFFIX.length) : path;
const mirrorHashes = {};
for (const path of mirrored) {
  mirrorHashes[path] = sha(blob(path));
  writeIfChanged(posix(join('upstream', 'triplan', mirrorName(path))), blob(path), changes.mirror);
}
for (const file of walk(mirrorRoot)) {
  const actual = posix(relative(mirrorRoot, file));
  const path = sourceName(actual);
  if (mirrorHashes[path] && mirrorName(path) === actual) continue;
  changes.removed.push(`upstream/triplan/${path}`);
  if (!check) rmSync(file);
}

// 3. Kit copies: Triplan files with placeholder rules applied to paths and text.
const derivedPaths = new Set(manifest.derived.map((entry) => entry.kit));
const generated = new Set();
const ruleCounts = {};
for (const entry of manifest.copy) {
  const rules = entry.rules ? manifest.rules[entry.rules] : [];
  if (entry.rules && !rules) fail(`Unknown rule set "${entry.rules}".`);
  const counts = entry.rules ? (ruleCounts[entry.rules] ??= rules.map(() => 0)) : [];
  const apply = (text) => rules.reduce((out, [from, to], i) => {
    const parts = out.split(from);
    counts[i] += parts.length - 1;
    return parts.join(to);
  }, text);
  const isDir = entry.from.endsWith('/');
  const sources = isDir ? files.filter((path) => path.startsWith(entry.from)) : files.filter((path) => path === entry.from);
  if (!sources.length) fail(`Nothing in Triplan matches "${entry.from}": update sync/triplan.json.`);
  for (const path of sources) {
    const rel = isDir ? path.slice(entry.from.length) : '';
    if (isDir && (entry.except || []).includes(rel)) continue;
    const target = isDir ? `${entry.to}${apply(rel)}` : entry.to;
    if (derivedPaths.has(target)) fail(`${target} is both copied and derived in sync/triplan.json.`);
    const buffer = blob(path);
    const output = isText(buffer) && rules.length ? Buffer.from(apply(buffer.toString('utf8')), 'utf8') : buffer;
    generated.add(target);
    writeIfChanged(target, output, changes.kit);
  }
}
for (const [name, counts] of Object.entries(ruleCounts)) {
  manifest.rules[name].forEach(([from], i) => {
    if (!counts[i]) fail(`Rule "${from}" (${name}) no longer matches any copied Triplan file: Triplan changed; review the rule in sync/triplan.json.`);
  });
}
for (const target of lock.generated) {
  if (generated.has(target) || derivedPaths.has(target)) continue;
  changes.removed.push(target);
  if (!check && existsSync(join(root, target))) rmSync(join(root, target));
}

// 4. Derived kit files: hand-adapted; report the ones whose Triplan sources changed.
const stale = [];
for (const entry of manifest.derived) {
  const recorded = lock.derived[entry.kit] || {};
  const changed = entry.from.filter((path) => !files.includes(path) || recorded[path] !== sha(blob(path)));
  const missing = !existsSync(join(root, entry.kit));
  if (missing || changed.length) stale.push({ kit: entry.kit, missing, changed });
}

// 5. Report and record.
const short = commit.slice(0, 7);
console.log(`Triplan ${manifest.source.repository} ${source.ref} @ ${short} (${source.where})`);
const list = (title, items) => { if (items.length) console.log(`${title} (${items.length}):\n${items.map((item) => `  - ${item}`).join('\n')}`); };
list(check ? 'Mirror out of date' : 'Mirror updated', changes.mirror);
list(check ? 'Kit copies out of date' : 'Kit copies updated', changes.kit);
list(check ? 'Would remove' : 'Removed', changes.removed);
if (stale.length) {
  console.log(`Derived kit files to review (${stale.length}):`);
  for (const item of stale) {
    const why = item.missing ? 'missing' : `Triplan changed ${item.changed.join(', ')}`;
    console.log(`  - ${item.kit}: ${why}`);
  }
  console.log('  See what changed with: git diff -- upstream/triplan/<source> (.gitignore and other Git control');
  console.log(`  files carry a "${MIRROR_SUFFIX}" suffix there), adapt the kit file,`);
  console.log('  then run: node scripts/sync-from-triplan.mjs --reconciled <kit file>');
}
const upToDate = !changes.mirror.length && !changes.kit.length && !changes.removed.length;
if (check) {
  console.log(upToDate && !stale.length ? '✓ ERP Next is in sync with Triplan.' : '✗ ERP Next is behind Triplan: run the sync.');
  process.exit(upToDate && !stale.length ? 0 : 1);
}
Object.assign(lock, {
  repository: manifest.source.repository,
  branch: manifest.source.branch,
  commit,
  syncedAt: new Date().toISOString(),
  mirror: mirrorHashes,
  generated: [...generated].sort(),
  derived: lock.derived,
});
writeFileSync(lockPath, `${JSON.stringify(lock, null, 2)}\n`);
console.log(upToDate ? '✓ Nothing changed in the synced files.' : `✓ Synced. Review with git diff, then commit "Sync from Triplan ${short}".`);
if (stale.length) console.log('! Some derived kit files need review (listed above).');
