/* Starts the ERP Next demo: the plugin starter exactly as a kickoff assembles it (scripts/apply-kit.mjs with
   tests/starter/values.json and every generic module), in the Git-ignored .starter/demo/, served by its own local
   CRM Next preview (scripts/preview-crm-next.py with the starter's scripts/crm_next_application.py). Synthetic data
   in memory only; nothing is saved. Needs Python 3.
   Usage: npm start [-- --port 5190] */
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const record = JSON.parse(readFileSync(join(root, 'tests', 'starter', 'values.json'), 'utf8'));
const work = join(root, '.starter');
const project = join(work, 'demo');
const values = join(work, 'demo.json');
const args = process.argv.slice(2);
const port = args.includes('--port') ? args : ['--port', '5190', ...args];

mkdirSync(work, { recursive: true });
rmSync(project, { recursive: true, force: true });
writeFileSync(values, JSON.stringify({ ...record, values: { ...record.values, PROJECT_NAME: 'ERP Next', BOARD_TITLE: 'ERP Next — Démo' } }));
execFileSync(process.execPath, [join(root, 'scripts', 'apply-kit.mjs'), '--target', project, '--values', values], { stdio: ['ignore', 'ignore', 'inherit'] });

const preview = join(project, 'scripts', 'preview-crm-next.py');
const commands = process.platform === 'win32' ? [['python'], ['py', '-3'], ['python3']] : [['python3'], ['python']];
for (const [command, ...prefix] of commands) {
  const result = spawnSync(command, [...prefix, preview, ...port], { stdio: 'inherit' });
  if (result.error?.code === 'ENOENT') continue;
  process.exit(result.status ?? 1);
}
console.error('The demo needs Python 3 (https://www.python.org/downloads/).');
process.exit(1);
