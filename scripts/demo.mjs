/* Starts the ERP Next demo (demo/serve.py) with whichever Python 3 command this computer has.
   Usage: npm start [-- --port 5190] */
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../demo/serve.py', import.meta.url));
const commands = process.platform === 'win32' ? [['python'], ['py', '-3'], ['python3']] : [['python3'], ['python']];

for (const [command, ...prefix] of commands) {
  const result = spawnSync(command, [...prefix, script, ...process.argv.slice(2)], { stdio: 'inherit' });
  if (result.error?.code === 'ENOENT') continue;
  process.exit(result.status ?? 1);
}
console.error('The demo needs Python 3 (https://www.python.org/downloads/).');
process.exit(1);
