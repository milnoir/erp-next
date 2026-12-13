#!/usr/bin/env node
/* Copy the project kit into a new project, filling the {{PLACEHOLDERS}}. No dependencies.

   node scripts/apply-kit.mjs --target <project folder> --values <values.json> [--modules a,b] [--brand <brand.json>] [--dry-run] [--force]

   <values.json> is either a flat object {"PROJECT_NAME": "...", ...} or a project record
   {"values": {...}, "modules": [...]} such as the project's erp-next.json. Every placeholder listed in
   sync/triplan.json must have a value. Existing files are never overwritten without --force.
   Then the CRM Next core and the chosen modules (--modules, else the record's "modules") are copied from
   the mirror by the kit's scripts/crm-next.mjs, which writes the project's crm-next.lock.json. */
import { applyBrand } from './brand.mjs';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const kitRoot = join(root, 'kit');
const args = process.argv.slice(2);
const option = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const dryRun = args.includes('--dry-run');
const force = args.includes('--force');
const fail = (message) => { console.error(`✗ ${message}`); process.exit(1); };

const targetDir = option('--target');
const valuesFile = option('--values');
if (!targetDir || !valuesFile) fail('Usage: node scripts/apply-kit.mjs --target <folder> --values <values.json> [--modules a,b] [--brand <brand.json>] [--dry-run] [--force]');

const { placeholders } = JSON.parse(readFileSync(join(root, 'sync', 'triplan.json'), 'utf8'));
const raw = JSON.parse(readFileSync(resolve(valuesFile), 'utf8'));
const values = raw.values ?? raw;
const modules = option('--modules') ?? (Array.isArray(raw.modules) ? raw.modules.join(',') : '');
const missing = Object.keys(placeholders).filter((key) => typeof values[key] !== 'string' || !values[key].trim());
if (missing.length) fail(`Missing values: ${missing.join(', ')}`);
if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(values.PROJECT_SLUG)) fail('PROJECT_SLUG must be lower-case words joined by hyphens.');
// These values land in PHP code and file names (the plugin starter).
if (!/^[A-Z][A-Za-z0-9]*$/.test(values.PHP_NAMESPACE) || values.PHP_NAMESPACE === 'CrmNext') fail('PHP_NAMESPACE must be one PascalCase word of letters and digits, other than CrmNext.');
if (!/^[a-z0-9][a-z0-9_-]*\.php$/.test(values.PLUGIN_MAIN_FILE)) fail('PLUGIN_MAIN_FILE must be a lower-case file name ending in .php.');
for (const key of ['PRODUCTION_HOST', 'STAGING_HOST']) if (!/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(values[key])) fail(`${key} must be a lower-case host name.`);

// Our placeholders are {{UPPER_SNAKE}} with no spaces, so GitHub Actions expressions (${{ github.x }},
// ${{ !cancelled() }}) never match. A "$" before one is filled too: Codex skill mentions read
// "$triplan-crm-ui" in Triplan, hence "${{PROJECT_SLUG}}-crm-ui" in the kit.
const placeholder = /\{\{([A-Z][A-Z0-9_]*)\}\}/g;
const fill = (text) => text.replace(placeholder, (match, key) => (key in values ? values[key] : match));
const walk = (dir) => readdirSync(dir, { withFileTypes: true })
  .flatMap((entry) => entry.isDirectory() ? walk(join(dir, entry.name)) : [join(dir, entry.name)]);

const plan = [];
const leftovers = new Set();
for (const file of walk(kitRoot)) {
  const rel = relative(kitRoot, file).split(sep).join('/');
  const target = fill(rel);
  let buffer = readFileSync(file);
  if (!buffer.includes(0)) {
    const text = fill(buffer.toString('utf8'));
    for (const [, key] of text.matchAll(placeholder)) leftovers.add(`${key} in ${rel}`);
    buffer = Buffer.from(text, 'utf8');
  }
  for (const [, key] of target.matchAll(placeholder)) leftovers.add(`${key} in the path ${rel}`);
  plan.push({ target, buffer });
}
if (leftovers.size) fail(`Unknown placeholders:\n  - ${[...leftovers].join('\n  - ')}`);

if (args.includes('--brand')) {
  const manifest = option('--brand');
  if (!manifest || manifest.startsWith('--')) fail('Expected --brand <brand.json>');
  try { applyBrand(plan, resolve(manifest), values.PROJECT_SLUG); } catch (error) { fail(error.message); }
}
const destination = resolve(targetDir);
const conflicts = plan.filter(({ target }) => existsSync(join(destination, target))).map(({ target }) => target);
if (conflicts.length && !force) fail(`These files already exist in ${destination} (use --force to overwrite):\n  - ${conflicts.join('\n  - ')}`);

const crmNext = (...extra) => execFileSync(process.execPath, [join(kitRoot, 'scripts', 'crm-next.mjs'), 'assemble',
  '--source', root, '--target', destination, '--modules', modules, ...extra], { stdio: 'inherit' });
if (dryRun) {
  console.log(`Would write ${plan.length} files to ${destination}${conflicts.length ? `, overwriting ${conflicts.length}` : ''}.`);
  if (!existsSync(destination)) process.exit(0);
  try { crmNext('--dry-run', ...(force ? ['--force'] : [])); } catch { process.exit(1); }
  process.exit(0);
}
for (const { target, buffer } of plan) {
  const path = join(destination, target);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, buffer);
}
console.log(`✓ Wrote ${plan.length} kit files to ${destination}.`);
try { crmNext(...(force ? ['--force'] : [])); } catch { fail('The CRM Next files were not copied; fix the problem above, then run scripts/crm-next.mjs assemble in the project.'); }
console.log('  After "git add", mark the shell scripts executable:');
console.log('  git update-index --chmod=+x scripts/deploy.sh scripts/server-test.sh scripts/check-shared-files.sh .claude/hooks/cloud-session-start.sh');
