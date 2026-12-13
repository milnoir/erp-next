// Native host sessions use the same operations one event at a time. The optional
// Codex CLI adapter waits for the real child processes and saves each response.
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { readFileSync } from 'node:fs';
import { actions, checkWorkerBase, commitPrepared, prepare, report, started } from './sessions.mjs';

export function codexSession(job, output, startProcess = spawn) {
  return new Promise((resolve, reject) => {
    const child = startProcess('codex', ['exec', '--sandbox', 'workspace-write', '--output-last-message', output, '-'],
      { cwd: job.cwd, stdio: ['pipe', 'ignore', 'ignore'] });
    child.once('error', reject);
    child.stdin.on('error', reject);
    child.once('close', code => {
      if (code !== 0) return reject(Error(`Codex exited ${code}. Review the session before retrying.`));
      try { resolve(JSON.parse(readFileSync(output, 'utf8'))); } catch (error) { reject(error); }
    });
    child.stdin.end(job.prompt);
  });
}

export async function runSessions(state, store, launch = codexSession) {
  while (true) {
    const next = actions(state, true);
    if (next.wait.length) throw Error('Already running or interrupted. Reconcile recorded sessions before resuming.');
    if (next.action === 'prepare-test') {
      prepare(state);
      store.save(state);
      continue;
    }
    if (next.action !== 'launch') return next;
    for (const job of next.launch) checkWorkerBase(state, job);
    const group = next.launch.map(job => {
      const session = randomUUID();
      started(state, job.ticket, session);
      return { job, session };
    });
    store.save(state);
    await Promise.all(group.map(async ({ job, session }) => {
      const output = join(store.directory, job.ticket + '.json');
      try {
        let result = await launch(job, output);
        if (result.ticket !== job.ticket) throw Error('Mismatched response ticket');
        if (result.status === 'prepared') result = commitPrepared(state, job, result);
        report(state, { ...result, session });
      } catch (error) {
        report(state, { ticket: job.ticket, session, status: 'blocked', reason: error.message });
      }
      store.save(state);
    }));
  }
}
