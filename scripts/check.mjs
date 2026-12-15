#!/usr/bin/env node
/* Static checks with no dependencies. Run before committing: npm run check
   1. Every local link in ERP Next's documents and the kit's documents points to an existing file. A kit link may
      point to a file the project receives from the mirror (scripts/crm-next.mjs copies it, for example
      docs/crm-next-core.md); links with a placeholder are skipped.
   2. Every script parses.
   3. The module catalog (modules.json) matches the mirrored CRM Next manifests and the README, and the starter's
      test values (tests/starter/values.json) name only available modules and fill every placeholder. Triplan's
      compatibility module of the earlier global names (core-manifest.json « legacyNames.module », Triplan #1298) is
      not offered to projects: the catalog never names it. */
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const errors = [];
const read = (file) => readFileSync(join(root, file), 'utf8');
const json = (file) => JSON.parse(read(file));
const posix = (path) => path.split('\\').join('/');
const walk = (dir, keep, skip = () => false) => existsSync(join(root, dir)) ? readdirSync(join(root, dir), { withFileTypes: true })
  .flatMap((entry) => {
    const path = posix(join(dir, entry.name));
    if (skip(path, entry)) return [];
    return entry.isDirectory() ? walk(path, keep, skip) : keep(path) ? [path] : [];
  }) : [];

// 1. Links
const isMarkdown = (path) => path.endsWith('.md');
const own = [
  ...['README.md', 'ROADMAP.md', 'ADOPTING.md', 'AGENTS.md', 'CLAUDE.md'].filter((file) => existsSync(join(root, file))),
  ...walk('docs', isMarkdown), ...walk('demo', isMarkdown), ...walk('sync', isMarkdown), ...walk('.agents', isMarkdown),
];
// The kit's own documents; the imported third-party skills keep their upstream text.
const kit = [...walk('kit', isMarkdown, (path) => /^kit\/\.agents\/skills\/[^/]+\/(?!SKILL\.md$)/.test(path))];
let links = 0;
for (const file of [...own, ...kit]) {
  const text = read(file).replace(/```[\s\S]*?```/g, '').replace(/`[^`\n]*`/g, '');
  for (const [, target] of text.matchAll(/\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
    if (/^(?:[a-z]+:|#|\{\{)/i.test(target) || target.includes('{{')) continue;
    const path = decodeURIComponent(target.replace(/#.*$/, ''));
    if (!path) continue;
    links += 1;
    const local = posix(join(dirname(file), path));
    const mirrored = file.startsWith('kit/') && existsSync(join(root, 'upstream', 'triplan', relative('kit', local)));
    if (!existsSync(join(root, local)) && !mirrored) errors.push(`${file} links to a missing file: ${target}`);
  }
}

// 2. Scripts
const scripts = [...walk('scripts', (path) => /\.m?js$/.test(path)), ...walk('kit/scripts', (path) => /\.m?js$/.test(path))];
for (const file of scripts) {
  const result = spawnSync(process.execPath, ['--check', join(root, file)], { encoding: 'utf8' });
  if (result.status !== 0) errors.push(`${file} does not parse:\n${result.stderr.trim()}`);
}

// 3. Module catalog
const { modules } = json('modules.json');
const ids = new Set(modules.map((module) => module.id));
if (ids.size !== modules.length) errors.push('modules.json has duplicate ids');
const frontManifest = json('upstream/triplan/assets/crm-next/core-manifest.json');
const front = frontManifest.modules;
const compatibility = frontManifest.legacyNames?.module;
const php = json('upstream/triplan/includes/CrmNext/manifest.json').modules;
const manifestNames = new Set([...Object.keys(front), ...Object.keys(php)]);
const catalogNames = new Set(modules.flatMap((module) => module.crmNext ?? []));
const readme = read('README.md');
for (const module of modules) {
  for (const id of module.dependsOn ?? []) if (!ids.has(id)) errors.push(`modules.json: ${module.id} depends on an unknown module "${id}"`);
  for (const name of module.crmNext ?? []) if (!manifestNames.has(name)) errors.push(`modules.json: ${module.id} names "${name}", which no CRM Next manifest has`);
  if (module.status === 'available' && module.id !== 'core' && !(module.crmNext ?? []).length) errors.push(`modules.json: ${module.id} is available but names no CRM Next module`);
  if (compatibility && (module.crmNext ?? []).includes(compatibility)) errors.push(`modules.json: ${module.id} names "${compatibility}", Triplan's compatibility module, which projects do not copy`);
  if (!readme.includes(`| ${module.name.en} `)) errors.push(`README.md: the module table has no row for "${module.name.en}"`);
}
for (const name of manifestNames) if (!catalogNames.has(name) && name !== compatibility) errors.push(`modules.json: CRM Next module "${name}" is missing from the catalog`);
const starter = json('tests/starter/values.json');
for (const id of starter.modules) {
  const module = modules.find((entry) => entry.id === id);
  if (!module || module.status !== 'available') errors.push(`tests/starter/values.json: "${id}" is not an available module`);
}
for (const name of Object.keys(json('sync/triplan.json').placeholders)) {
  if (!(name in starter.values)) errors.push(`tests/starter/values.json has no value for ${name}`);
}

if (errors.length) {
  console.error(`✗ ${errors.length} problem(s):\n${errors.map((error) => `  - ${error}`).join('\n')}`);
  process.exit(1);
}
console.log(`✓ ${links} links in ${own.length + kit.length} documents, ${scripts.length} scripts and ${modules.length} catalog modules checked`);
