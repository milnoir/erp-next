import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { actions, answer, archived, begin, createGroup, finish, journal, prepare, report, retest, retry, started } from '../kit/scripts/sessions.mjs';
import { catalog, codexSession, runSessions } from '../kit/scripts/session-runner.mjs';
import { route } from '../kit/scripts/model-routing.mjs';
import { randomUUID } from 'node:crypto';

const plan = JSON.parse(readFileSync(new URL('../docs/issue-plan.example.json', import.meta.url)));
const cli = fileURLToPath(new URL('../kit/scripts/orchestrate.mjs', import.meta.url));
const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const head = cwd => git(cwd, 'rev-parse', 'HEAD');
function commit(cwd, file, text) {
  writeFileSync(join(cwd, file), text);
  git(cwd, 'add', file);
  git(cwd, 'commit', '-qm', text);
  return head(cwd);
}

// Isolated repositories exercise real commits and detached test merges. Fetch the
// local commits explicitly to model the shared objects of client worktrees.
function fixture(t, settings, count = 2) {
  const root = mkdtempSync(join(tmpdir(), 'erp-sessions-'));
  t.after(() => rmSync(root, { force: true, recursive: true }));
  const qa = join(root, 'qa');
  const identity = cwd => {
    git(cwd, 'config', 'user.name', 'Fixture');
    git(cwd, 'config', 'user.email', 'fixture@example.test');
    git(cwd, 'config', 'commit.gpgsign', 'false');
  };
  git(root, 'init', '-q', '-b', 'develop', qa);
  identity(qa);
  const base = commit(qa, 'README', 'initial');
  git(qa, 'switch', '--detach', base);
  const tasks = Array.from({ length: count }, (_, i) => {
    const task = plan.issues.slice(0, 2)[i] ?? { ...plan.issues[0], id: 'TASK-' + i };
    const cwd = join(root, task.id);
    const branch = 'feature/' + (i + 1) + '-sample';
    git(root, 'clone', '-q', qa, cwd);
    identity(cwd);
    git(cwd, 'switch', '-c', branch);
    return { ...task, number: i + 1, cwd, branch, writes: [task.id + '.txt'] };
  });
  const state = createGroup('v1', base, tasks, qa, settings);
  const store = journal(qa);
  store.save(state);
  const implement = job => {
    const sha = commit(job.cwd, job.id + '.txt', job.ticket);
    git(qa, 'fetch', '-q', job.cwd, 'HEAD');
    return { ticket: job.ticket, status: 'ready', sha, evidence: 'Ran the unit tests' };
  };
  const tested = (job, fail = []) => ({
    ticket: job.ticket, revision: job.revision, status: 'tested',
    results: state.tasks.map(({ id, sha }) => ({ id, sha, outcome: fail.includes(id) ? 'fail' : 'pass',
      evidence: fail.includes(id) ? '3 reserved, expected 7, got 10' : 'Passed acceptance checks' }))
  });
  return { qa, state, store, implement, tested };
}

test('parallel sessions → one combined test → targeted fix → full retest → verified staging', async t => {
  const { state, store, implement, tested, qa } = fixture(t);
  const events = [], archivedThreads = [], threads = new Map();
  let release;
  const bothStarted = new Promise(resolve => { release = resolve; });
  const result = await runSessions(state, store, async (job, output, observe) => {
    const thread = randomUUID();
    threads.set(job.role + (job.id ?? state.round), thread);
    observe(thread);
    events.push(job.role + (job.id ? '-' + job.id : ''));
    if (job.role === 'implement') {
      if (events.length === 2) release();
      await bothStarted;
    }
    if (job.role !== 'test') {
      if (job.role === 'fix') assert.match(job.prompt, /expected 7/);
      return implement(job);
    }
    assert.equal(job.revision, head(qa));
    for (const task of state.tasks) git(qa, 'merge-base', '--is-ancestor', task.sha, job.revision);
    return tested(job, state.round === 0 ? ['STOCK'] : []);
  }, thread => archivedThreads.push(thread));
  assert.deepEqual(archivedThreads, [threads.get('implementSEUIL'), threads.get('fixSTOCK'), threads.get('test1')]);
  assert.equal(actions(store.read()).archive.length, 0);
  const clean = state.history.find(j => j.id === 'SEUIL');
  const record = JSON.parse(readFileSync(join(store.directory, 'workers', clean.ticket + '.json')));
  assert.equal(record.report.sha, state.tasks[1].sha);
  assert.equal(record.thread, threads.get('implementSEUIL'));
  assert.throws(() => archived(state, state.history[0].ticket, threads.get('implementSTOCK')), /clean session/);
  assert.deepEqual(events, ['implement-STOCK', 'implement-SEUIL', 'test', 'fix-STOCK', 'test']);
  assert.equal(result.action, 'integrate');
  assert.equal(store.read().history.length, 4);
  assert.equal(new Set([...state.history, ...state.jobs].map(j => j.session)).size, 5);
  git(qa, 'update-ref', 'refs/remotes/origin/develop', head(qa));
  const receipt = { revision: head(qa), evidence: 'Staging smoke and acceptance passed' };
  assert.throws(() => finish(state, { delivered: [] }, receipt, qa), /Verify staging/);
  const board = { delivered: ['STOCK', 'SEUIL'] };
  assert.throws(() => finish(state, board, { ...receipt, revision: state.base }, qa), /current develop/);
  finish(state, board, receipt, qa);
  store.save(state);
  store.archive(state);
  assert.equal(store.read(), null);
});

test('resume waits for the outstanding session and rejects stale or incomplete reports', t => {
  const { state, store, implement, tested } = fixture(t);
  const [a, b] = state.jobs;
  started(state, a.ticket, 'worker-a');
  started(state, b.ticket, 'worker-b');
  const data = { ...implement(a), session: 'worker-a' };
  report(state, data);
  store.save(state);
  assert.deepEqual(actions(store.read()).wait, [{ ticket: b.ticket, session: 'worker-b' }]);
  assert.throws(() => prepare(state), /Wait/);
  assert.throws(() => report(state, data), /duplicate/);
  report(state, { ...implement(b), session: 'worker-b' });
  prepare(state);
  const [job] = state.jobs;
  assert.throws(() => started(state, job.ticket, 'worker-a'), /fresh/);
  started(state, job.ticket, 'tester');
  assert.throws(() => retest(state, 'Still running'), /Wait for all/);
  const qa = { ...tested(job), session: 'tester' };
  assert.throws(() => report(state, { ...qa, results: [] }), /coverage/);
  assert.throws(() => report(state, { ...qa, revision: state.base }), /revision/);
  qa.results[0].sha = state.base;
  assert.throws(() => report(state, qa), /stale/);
  assert.throws(() => finish(state, {}, {}), /Independent/);
});

test('blocked, interrupted and invalid reports never advance or silently start extra sessions', async t => {
  const { state, store, implement } = fixture(t);
  const result = await runSessions(state, store, async job => {
    if (job.id === 'STOCK') throw Error('Test environment unavailable');
    return implement(job);
  });
  assert.equal(result.action, 'recover');
  assert.match(result.blocked[0].reason, /unavailable/);
  assert.equal(result.archive.length, 0);
  const [job] = state.jobs;
  const old = job.ticket;
  retry(state, old, 'Service restored');
  assert.notEqual(job.ticket, old);
  assert.equal(actions(state).launch.length, 1);
  started(state, job.ticket, 'replacement');
  await assert.rejects(runSessions(state, store, async () => assert.fail()), /interrupted/);
  assert.throws(() => report(state, { ticket: old, session: 'replacement' }), /Stale/);
});

test('corrections continue beyond two rounds, increase reasoning and require new tests on change', async t => {
  const { state, store, implement, tested, qa } = fixture(t);
  const efforts = [];
  const result = await runSessions(state, store, async job => {
    if (job.role === 'test') return tested(job, state.round < 3 ? ['SEUIL'] : []);
    if (job.role === 'fix') efforts.push(job.routing.effort);
    return implement(job);
  });
  assert.equal(result.action, 'integrate');
  assert.deepEqual(efforts, ['high', 'xhigh', 'xhigh']);
  assert.equal(state.round, 3);
  assert.equal(actions(state).action, 'integrate');
  const task = state.tasks[0];
  commit(task.cwd, 'STOCK.txt', 'one more change');
  git(qa, 'update-ref', 'refs/remotes/origin/develop', head(qa));
  assert.throws(() => finish(state, { delivered: ['STOCK', 'SEUIL'] }, { revision: head(qa), evidence: 'ok' }, qa), /changed/);
  git(qa, 'fetch', '-q', task.cwd, 'HEAD');
  retest(state, 'Changed after review');
  assert.equal(actions(state).launch[0].role, 'test');
  assert.equal(state.approved, false);
});

test('the coordinator runs from an absolute path through a linked directory', t => {
  const dir = mkdtempSync(join(tmpdir(), 'erp-link-'));
  t.after(() => rmSync(dir, { force: true, recursive: true }));
  symlinkSync(dirname(cli), join(dir, 'scripts'), 'junction');
  const file = join(dir, 'plan.json');
  writeFileSync(file, JSON.stringify(plan));
  const output = execFileSync(process.execPath, [join(dir, 'scripts', 'orchestrate.mjs'), 'plan', file], { encoding: 'utf8' });
  assert.deepEqual(JSON.parse(output).waves[0].parallel, ['STOCK', 'SEUIL']);
});

test('new work cannot bypass an active session group, including after a restart', t => {
  const { qa, state } = fixture(t);
  writeFileSync(join(qa, 'erp-next.json'), '{"values":{}}');
  const run = (...args) => execFileSync(process.execPath, [cli, ...args], { cwd: qa, encoding: 'utf8', stdio: 'pipe' });
  const files = join(qa, 'docs');
  mkdirSync(files);
  writeFileSync(join(files, 'issue-plan.json'), JSON.stringify(plan));
  assert.equal(JSON.parse(run('next')).sessions.group, state.id);
  for (const command of [['claim', 'ALERTE'], ['refresh'], ['setup']])
    assert.throws(() => run(...command), /active group/);
  assert.throws(() => createGroup('v1', '', [], '', { slots: 0 }), /slots/);
  assert.throws(() => begin(plan, {}, { worktrees: {} }), /group size/);
});

test('CLI adapter passes prompts to separate working directories and waits for a final JSON response', async t => {
  const cwd = mkdtempSync(join(tmpdir(), 'erp-session-cli-'));
  t.after(() => rmSync(cwd, { force: true, recursive: true }));
  const output = join(cwd, 'reply.json');
  const job = { cwd, prompt: 'A complete session assignment', routing: { model: 'gpt-fast', effort: 'low' } };
  const threads = [], id = randomUUID();
  const result = await codexSession(job, output, thread => threads.push(thread), (program, args, options) => {
    assert.equal(program, 'codex');
    assert.equal(options.cwd, cwd);
    assert.deepEqual(args, ['exec', '--json', '--model', 'gpt-fast', '-c', 'model_reasoning_effort="low"',
      '--sandbox', 'workspace-write', '--output-last-message', output, '-']);
    return spawn(process.execPath, ['-e', `
      const fs = require('node:fs');
      console.log(JSON.stringify({ type: 'thread.started', thread_id: '${id}' }));
      const prompt = fs.readFileSync(0, 'utf8');
      fs.writeFileSync(process.argv[1], JSON.stringify({ prompt, status: 'blocked' }));
    `, output], options);
  });
  assert.deepEqual(result, { prompt: job.prompt, status: 'blocked' });
  assert.deepEqual(threads, [id]);
  await assert.rejects(codexSession(job, output, undefined, (_, args, options) =>
    spawn(process.execPath, ['-e', 'process.exit(3)'], options)), /exited 3/);
});

test('CLI workers leave changes for scoped feature commits and out-of-scope files stop the group', async t => {
  const { state, store } = fixture(t);
  const result = await runSessions(state, store, async job => {
    writeFileSync(join(job.cwd, job.id === 'STOCK' ? 'STOCK.txt' : 'another-task.txt'), 'change');
    return { ticket: job.ticket, status: 'prepared', evidence: 'Local checks passed' };
  });
  assert.equal(result.action, 'recover');
  assert.match(result.blocked[0].reason, /outside the scope/);
  assert.match(git(state.tasks[0].cwd, 'log', '-1', '--format=%B'), /Closes #1/);
  assert.equal(head(state.tasks[1].cwd), state.base);
});

test('routing uses the available catalog, risk, task type and supported effort levels', () => {
  const models = catalog([
    { slug: 'gpt-fast-luna', visibility: 'list', priority: 3, supported_reasoning_levels: [{ effort: 'low' }] },
    { slug: 'gpt-strong', visibility: 'list', priority: 1, supported_reasoning_levels: [{ effort: 'high' }, { effort: 'xhigh' }] },
    { slug: 'gpt-general', visibility: 'list', priority: 2, supported_reasoning_levels: [{ effort: 'medium' }] },
    { slug: 'gpt-hidden', visibility: 'hide', priority: 0 }
  ]);
  const tasks = structuredClone(plan.issues);
  const state = createGroup('v1', 'base', tasks, 'qa', { models });
  assert.deepEqual(actions(state).launch.map(j => [j.routing.model, j.routing.effort]), [
    ['gpt-general', 'medium'], ['gpt-fast-luna', 'low'], ['gpt-strong', 'high'], ['gpt-strong', 'high']
  ]);
  tasks[1].zones = ['Paiements'];
  assert.equal(route(state, { role: 'test' }).effort, 'xhigh');
  state.models = models.slice(0, 1);
  assert.equal(route(state, state.jobs[0]).effort, 'high');
  assert.throws(() => createGroup('v1', 'base', tasks, 'qa', { models: [{ name: '--bad' }] }), /model/);
});

test('more than three simultaneous workers and the next queued worker starts before the slowest ends', async t => {
  const { state, store, implement, tested } = fixture(t, { slots: 4 }, 5);
  assert.equal(actions(state).queued.length, 1);
  assert.equal(actions({ ...state, slots: undefined }).launch.length, 5);
  let release;
  const slow = new Promise(resolve => { release = resolve; });
  let active = 0, peak = 0;
  const result = await runSessions(state, store, async job => {
    if (job.role === 'test') {
      assert.equal(active, 0);
      return tested(job);
    }
    active++;
    peak = Math.max(active, peak);
    if (job.id === 'TASK-4') release();
    if (job.id !== 'SEUIL') await slow;
    active--;
    return implement(job);
  });
  assert.equal(result.action, 'integrate');
  assert.equal(peak, 4);
});

test('business questions preserve other work and require an explicit answer before retrying', async t => {
  const { state, store, implement, tested } = fixture(t, { slots: 1 });
  const pending = await runSessions(state, store, async job => job.id === 'STOCK'
    ? { ticket: job.ticket, status: 'decision', question: 'Include pending reservations?', recommendation: 'Include confirmed only' }
    : implement(job));
  assert.equal(pending.action, 'decision');
  assert.equal(pending.decisions.length, 1);
  assert.ok(state.tasks[1].sha);
  const ticket = pending.decisions[0].ticket;
  assert.throws(() => retry(state, ticket, 'ignore'), /Only retry/);
  assert.throws(() => answer(state, ticket, ''), /answer/);
  assert.throws(() => prepare(state), /Wait/);
  answer(state, ticket, 'Confirmed reservations only');
  assert.equal(actions(state).launch.length, 1);
  const done = await runSessions(state, store, async job => {
    assert.match(job.prompt, /Confirmed reservations only/);
    return job.role === 'test' ? tested(job) : implement(job);
  });
  assert.equal(done.action, 'integrate');
  assert.equal(done.archive.length, 3);
  assert.ok(done.archive.every(j => j.ticket !== ticket && !j.thread));
});

test('a technical obstacle triggers a stronger diagnostic session without asking the owner', async t => {
  const { state, store, implement, tested } = fixture(t);
  const genuine = randomUUID(), spoofed = randomUUID(), attempts = [];
  const result = await runSessions(state, store, async (job, output, observe) => {
    if (job.role === 'test') return tested(job);
    if (job.id === 'STOCK') {
      if (!job.recovery) return { ticket: job.ticket, status: 'blocked', reason: 'Fixture missing' };
      assert.match(job.prompt, /Fixture missing/);
      assert.equal(job.routing.effort, 'xhigh');
      observe(genuine);
    }
    return { ...implement(job), thread: spoofed };
  }, id => { attempts.push(id); throw Error('Archive temporarily unavailable'); });
  assert.equal(result.action, 'integrate');
  assert.deepEqual(attempts, [genuine]);
  assert.match(result.archive.find(a => a.thread === genuine).archiveError, /retry/);
  const resumed = await runSessions(store.read(), store, () => assert.fail('Unexpected worker'), id => attempts.push(id));
  assert.deepEqual(attempts, [genuine, genuine]);
  assert.equal(resumed.archive.length, 2);
  assert.ok(resumed.archive.every(a => !a.thread));
  assert.equal(result.decisions.length, 0);
  assert.equal(state.history.filter(j => j.id === 'STOCK').length, 2);
});

test('native archive acknowledgments match clean child IDs and survive restart', t => {
  const { state, implement, tested, store } = fixture(t);
  const [worker] = state.jobs;
  for (const job of state.jobs) {
    started(state, job.ticket, job.id);
    report(state, { ...implement(job), session: job.id });
  }
  assert.deepEqual(actions(state).archive, []);
  prepare(state);
  const tester = state.jobs[0];
  started(state, tester.ticket, 'qa');
  report(state, { ...tested(tester, ['SEUIL']), session: 'qa' });
  assert.deepEqual(actions(state).archive.map(j => j.thread), ['STOCK']);
  assert.throws(() => archived(state, worker.ticket, 'someone-else'), /matching/);
  assert.throws(() => archived(state, tester.ticket, 'qa'), /clean/);
  archived(state, worker.ticket, 'STOCK');
  store.save(state);
  assert.deepEqual(actions(store.read()).archive, []);
});
