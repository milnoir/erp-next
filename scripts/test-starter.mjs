#!/usr/bin/env node
/* Assembles the plugin starter like a kickoff (scripts/apply-kit.mjs with tests/starter/values.json) into the
   Git-ignored .starter/, then runs a new project's checks on it: CRM Next files against their lock, the Jest
   suites, the core bundle check and Python tests (Triplan's build-crm-next.py and tests/python/), the PHP
   boundary check (check-crm-next-php.js), PHP syntax of every PHP file and the PHPUnit field suite (the project's
   tests and CRM Next's portable ones), with every generic module and with the core alone. The core-only project
   also gets an approved identity with a logo and a tab icon (tests/starter/brand.json, scripts/brand.mjs), so the
   project's tests see both a project with its own mark and icon and one with the starter's.

   npm run test:starter

   Jest: ERP Next's own node_modules (npm install). Python: $PYTHON, else « python » (Windows) or « python3 ».
   PHP: $PHP_BINARY, else « php » on the PATH. Composer: $COMPOSER_PHAR (run with that PHP), else « composer » on
   the PATH. Without them the PHP checks are skipped (reported). */
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const record = JSON.parse(readFileSync(join(root, 'tests', 'starter', 'values.json'), 'utf8'));
const php = process.env.PHP_BINARY || 'php';
const composer = process.env.COMPOSER_PHAR ? [php, process.env.COMPOSER_PHAR] : ['composer'];
const runs = (command) => spawnSync(command[0], [...command.slice(1), '--version'], { stdio: 'ignore', shell: process.platform === 'win32' && command[0] === 'composer' }).status === 0;
const hasPhp = runs([php]) && runs(composer);
const python = process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
const jest = join(root, 'node_modules', 'jest', 'bin', 'jest.js');
if (!existsSync(jest)) { console.error('✗ Jest is missing: run « npm install » in ERP Next.'); process.exit(1); }
const node = (...args) => execFileSync(process.execPath, args, { cwd: root, stdio: 'inherit' });
const walk = (dir) => readdirSync(dir, { withFileTypes: true })
  .flatMap((entry) => entry.isDirectory() ? walk(join(dir, entry.name)) : [join(dir, entry.name)]);
const tail = (text, lines) => text.trim().split('\n').slice(-lines).join('\n');

let failed = false;
const step = (ok, label, detail = '') => {
  if (!ok) failed = true;
  console.log(`${ok ? '✓' : '✗'} ${label}${detail ? `\n${detail}` : ''}`);
};
const work = join(root, '.starter');
mkdirSync(work, { recursive: true });
for (const [name, modules, brand] of [['all-modules', record.modules], ['core-only', ['core'], join(root, 'tests', 'starter', 'brand.json')]]) {
  console.log(`\n— Starter ${name} (.starter/${name})`);
  const project = join(work, name);
  const values = join(work, `${name}.json`);
  rmSync(project, { recursive: true, force: true });
  writeFileSync(values, JSON.stringify({ ...record, modules }));
  node(join(root, 'scripts', 'apply-kit.mjs'), '--target', project, '--values', values, ...(brand ? ['--brand', brand] : []));
  node(join(project, 'scripts', 'crm-next.mjs'), 'check', '--target', project);

  const preview = spawnSync(process.execPath, [join('scripts', 'orchestrate.mjs'), 'plan', join(root, 'docs', 'issue-plan.example.json')],
    { cwd: project, encoding: 'utf8' });
  step(preview.status === 0 && JSON.parse(preview.stdout).waves[0].parallel.length === 2,
    'Client kickoff preview', preview.status === 0 ? '' : tail(preview.stderr, 10));

  const suites = spawnSync(process.execPath, [jest, '--ci', '--silent', '--runInBand'], { cwd: project, encoding: 'utf8' });
  const output = `${suites.stdout}${suites.stderr}`;
  const summary = output.split('\n').filter((line) => /^(Test Suites|Tests):/.test(line)).join('; ');
  step(suites.status === 0, `Jest: ${summary || 'no summary'}`, suites.status === 0 ? '' : tail(output, 120));

  const bundle = spawnSync(python, [join('scripts', 'build-crm-next.py'), '--check-core'], { cwd: project, encoding: 'utf8' });
  step(bundle.status === 0, 'CRM Next core bundle check', bundle.status === 0 ? '' : tail(`${bundle.stdout}${bundle.stderr}`, 30));
  const pythonTests = readdirSync(join(project, 'tests', 'python')).filter((name) => /^test_.*\.py$/.test(name)).map((name) => `tests/python/${name}`);
  const unit = spawnSync(python, ['-m', 'unittest', ...pythonTests], { cwd: project, encoding: 'utf8' });
  step(unit.status === 0, `Python: ${pythonTests.length} files, ${tail(unit.stderr, 1)}`, unit.status === 0 ? '' : tail(`${unit.stdout}${unit.stderr}`, 60));
  const { PLUGIN_MAIN_FILE: main, PHP_NAMESPACE: namespace } = record.values;
  const boundary = spawnSync(process.execPath, [join('scripts', 'check-crm-next-php.js'), '--scan', `includes,${main}`, '--prefixes', `${namespace}\\,CrmNext\\`],
    { cwd: project, encoding: 'utf8' });
  step(boundary.status === 0, 'PHP boundary (check-crm-next-php.js)', tail(`${boundary.stdout}${boundary.stderr}`, 30));

  if (!hasPhp) continue;
  const files = walk(project).filter((file) => file.endsWith('.php') && !file.includes(`${join(project, 'vendor')}`));
  const lint = files.filter((file) => spawnSync(php, ['-l', file], { encoding: 'utf8' }).status !== 0);
  step(!lint.length, `PHP syntax: ${files.length} files`, lint.join('\n'));
  const install = spawnSync(composer[0], [...composer.slice(1), 'install', '--no-interaction', '--no-progress', '-q'],
    { cwd: project, encoding: 'utf8', shell: process.platform === 'win32' && composer[0] === 'composer' });
  if (install.status !== 0) { step(false, 'composer install', tail(`${install.stdout}${install.stderr}`, 20)); continue; }
  const phpunit = spawnSync(php, ['vendor/bin/phpunit', '--colors=never', '--testsuite', 'field'], { cwd: project, encoding: 'utf8' });
  step(phpunit.status === 0, `PHPUnit field: ${tail(phpunit.stdout, 1)}`, phpunit.status === 0 ? '' : tail(`${phpunit.stdout}${phpunit.stderr}`, 60));
}
if (!hasPhp) console.log('\n! PHP or Composer not found: PHP syntax and PHPUnit skipped.');
console.log(failed ? '\n✗ Starter checks failed.' : '\n✓ Starter checks passed.');
process.exit(failed ? 1 : 0);
