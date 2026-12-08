#!/usr/bin/env node
/* Assembles the plugin starter like a kickoff (scripts/apply-kit.mjs with tests/starter/values.json), then
   checks it: CRM Next files against their lock, PHP syntax of every file and the PHP smoke test
   (tests/starter/smoke.php), with every generic module and with the core alone.

   npm run test:starter [-- --keep]

   PHP: $PHP_BINARY, else « php » on the PATH; without PHP the PHP checks are skipped (reported). */
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const keep = process.argv.includes('--keep');
const record = JSON.parse(readFileSync(join(root, 'tests', 'starter', 'values.json'), 'utf8'));
const { PLUGIN_MAIN_FILE: mainFile, PROJECT_NAME: projectName } = record.values;
const php = process.env.PHP_BINARY || 'php';
const hasPhp = spawnSync(php, ['-v'], { stdio: 'ignore' }).status === 0;
const node = (...args) => execFileSync(process.execPath, args, { cwd: root, stdio: 'inherit' });
const walk = (dir) => readdirSync(dir, { withFileTypes: true })
  .flatMap((entry) => entry.isDirectory() ? walk(join(dir, entry.name)) : [join(dir, entry.name)]);

let failed = false;
const work = mkdtempSync(join(tmpdir(), 'erp-next-starter-'));
try {
  for (const [label, modules] of [['every generic module', record.modules], ['core alone', ['core']]]) {
    console.log(`\n— Starter with ${label}`);
    const project = join(work, label.replace(/\W+/g, '-'));
    const values = join(work, `${label.replace(/\W+/g, '-')}.json`);
    writeFileSync(values, JSON.stringify({ ...record, modules }));
    node(join(root, 'scripts', 'apply-kit.mjs'), '--target', project, '--values', values);
    node(join(project, 'scripts', 'crm-next.mjs'), 'check', '--target', project);
    if (!hasPhp) continue;
    const files = walk(join(project, 'includes')).filter((file) => file.endsWith('.php')).concat(join(project, mainFile));
    const lint = files.filter((file) => spawnSync(php, ['-l', file], { encoding: 'utf8' }).status !== 0);
    if (lint.length) { failed = true; console.error(`✗ PHP syntax errors:\n  - ${lint.join('\n  - ')}`); }
    else console.log(`✓ PHP syntax: ${files.length} files`);
    const smoke = spawnSync(php, [join(root, 'tests', 'starter', 'smoke.php'), project, mainFile, projectName], { encoding: 'utf8' });
    process.stdout.write(smoke.stdout);
    process.stderr.write(smoke.stderr);
    if (smoke.status !== 0) failed = true;
  }
  if (!hasPhp) console.log('\n! PHP not found ($PHP_BINARY or php on the PATH): PHP syntax and smoke test skipped.');
} finally {
  if (keep) console.log(`\nKept: ${work}`); else rmSync(work, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
