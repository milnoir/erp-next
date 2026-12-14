// Optional Codex CLI adapter. Native host sessions use the same journal one event at a time.
import { execFileSync, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { readFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { actions, archived, checkWorkerBase, commitPrepared, packet, prepare, report, retry, started } from './sessions.mjs';
import { validateModels } from './model-routing.mjs';

export function catalog(models) {
  const visible = models.filter(m => m.visibility === 'list' && /^gpt-/.test(m.slug))
    .sort((a, b) => a.priority - b.priority);
  return validateModels(visible.map(({ slug, supported_reasoning_levels: levels }, i) => ({
    name: slug, efforts: (levels ?? []).map(l => l.effort),
    tier: /-(mini|nano|luna)(-|$)/.test(slug) ? 'fast' : i === 0 || slug.endsWith('-astra') ? 'strong' : 'general'
  })));
}

function availableModels() {
  try {
    const raw = execFileSync('codex', ['debug', 'models'], {
      encoding: 'utf8', timeout: 30000, maxBuffer: 32 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore']
    });
    return catalog(JSON.parse(raw).models);
  } catch {
    return []; // Older hosts can inherit their configured model.
  }
}

const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

export function codexSession(job, output, observe = () => {}, startProcess = spawn) {
  return new Promise((resolve, reject) => {
    const { model, effort } = job.routing;
    const options = model ? ['--model', model] : [];
    if (model && effort) options.push('-c', 'model_reasoning_effort=' + JSON.stringify(effort));
    const child = startProcess('codex', ['exec', '--json', ...options, '--sandbox', 'workspace-write',
      '--output-last-message', output, '-'], { cwd: job.cwd, stdio: ['pipe', 'pipe', 'ignore'] });
    child.once('error', reject);
    child.stdin.on('error', reject);
    // Only trust the CLI's thread event. A model-written report cannot select an archive target.
    let observed = false;
    createInterface({ input: child.stdout }).on('line', line => {
      if (observed) return;
      let event;
      try { event = JSON.parse(line); } catch { return; }
      if (event.type === 'thread.started' && uuid.test(event.thread_id)) {
        observed = true;
        observe(event.thread_id);
      }
    });
    child.once('close', code => {
      if (code !== 0) return reject(Error(`Codex exited ${code}. Review the session before retrying.`));
      try { resolve(JSON.parse(readFileSync(output, 'utf8'))); } catch (error) { reject(error); }
    });
    child.stdin.end(job.prompt);
  });
}

function archiveThread(thread) {
  execFileSync('codex', ['archive', thread], { stdio: 'ignore', timeout: 30000 });
}

export async function runSessions(state, store, launch = codexSession, archive = archiveThread) {
  if (actions(state).wait.length) throw Error('Already running or interrupted. Reconcile recorded sessions before resuming.');
  if (launch === codexSession) state.models = availableModels();
  const attempted = new Set();
  while (true) {
    for (const item of actions(state).archive) {
      if (!item.cli || !uuid.test(item.thread) || attempted.has(item.ticket)) continue;
      attempted.add(item.ticket);
      try {
        await archive(item.thread);
        archived(state, item.ticket, item.thread);
      } catch {
        const job = [...state.history, ...state.jobs].find(j => j.ticket === item.ticket);
        job.archiveError = 'Local evidence saved. Verify the CLI archive and retry if needed.';
      }
      store.save(state);
    }
    const next = actions(state, true);
    if (next.action === 'prepare-test') {
      prepare(state);
      store.save(state);
      continue;
    }
    if (next.action !== 'launch') return next;
    const pending = state.jobs.filter(j => !j.session);
    // Each free slot takes the next task immediately. Only QA waits for the whole group.
    async function work() {
      while (pending.length) {
        const record = pending.shift();
        const job = packet(state, record, true);
        const session = randomUUID();
        started(state, job.ticket, session);
        record.cli = true;
        store.save(state);
        const output = join(store.directory, job.ticket + '.json');
        try {
          checkWorkerBase(state, record);
          let result = await launch(job, output, thread => {
            if (!uuid.test(thread) || [...state.history, ...state.jobs].some(j => j.thread === thread)) return;
            record.thread = thread;
            store.save(state);
          });
          if (result.ticket !== job.ticket) throw Error('Mismatched response ticket');
          if (result.status === 'prepared') result = commitPrepared(state, job, result);
          report(state, { ...result, session });
        } catch (error) {
          report(state, { ticket: job.ticket, session, status: 'blocked', reason: error.message });
          store.save(state);
          continue;
        }
        store.save(state);
        // Try a stronger diagnostic session on a clean checkout. Further recovery needs
        // the coordinator to address the obstacle before spending more on the same failure.
        if (record.report?.status === 'blocked' && !record.recovery) {
          try { checkWorkerBase(state, record); } catch { continue; }
          retry(state, record.ticket, 'Diagnose the obstacle and try a different technical approach.');
          store.save(state);
        }
      }
    }
    await Promise.all(next.launch.map(() => work()));
  }
}
