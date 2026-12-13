import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { actions, begin, createGroup, finish, journal, prepare, report, retest, retry, started } from '../kit/scripts/sessions.mjs';
import { codexSession, runSessions } from '../kit/scripts/session-runner.mjs';
import { validate } from '../kit/scripts/issue-plan.mjs';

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
function fixture(t, limit) {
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
  const tasks = plan.issues.slice(0, 2).map((task, i) => {
    const cwd = join(root, task.id);
    const branch = 'feature/' + (i + 1) + '-sample';
    git(root, 'clone', '-q', qa, cwd);
    identity(cwd);
    git(cwd, 'switch', '-c', branch);
    return { ...task, number: i + 1, cwd, branch, writes: [task.id + '.txt'] };
  });
  const state = createGroup('v1', base, tasks, qa, limit);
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
  const events = [];
  let release;
  const bothStarted = new Promise(resolve => { release = resolve; });
  const result = await runSessions(state, store, async job => {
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
  });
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
  assert.equal(result.action, 'blocked');
  assert.match(result.blocked[0].reason, /unavailable/);
  const [job] = state.jobs;
  const old = job.ticket;
  retry(state, old, 'Service restored');
  assert.notEqual(job.ticket, old);
  assert.equal(actions(state).launch.length, 1);
  started(state, job.ticket, 'replacement');
  await assert.rejects(runSessions(state, store, async () => assert.fail()), /interrupted/);
  assert.throws(() => report(state, { ticket: old, session: 'replacement' }), /Stale/);
});

test('repeated failures stop at the configured limit, and changed commits require new tests', async t => {
  const { state, store, implement, tested, qa } = fixture(t, 1);
  const result = await runSessions(state, store, async job => job.role === 'test' ? tested(job, ['SEUIL']) : implement(job));
  assert.equal(result.action, 'escalate');
  assert.equal(state.round, 1);
  assert.throws(() => finish(state, {}, {}), /Independent/);
  retest(state, 'Coordinator resolved a test fixture issue');
  await runSessions(state, store, async job => tested(job));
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
  assert.throws(() => validate({ ...plan, maxFixRounds: -1 }), /maxFixRounds/);
  assert.throws(() => begin(plan, {}, { worktrees: {} }), /group size/);
});

test('CLI adapter passes prompts to separate working directories and waits for a final JSON response', async t => {
  const cwd = mkdtempSync(join(tmpdir(), 'erp-session-cli-'));
  t.after(() => rmSync(cwd, { force: true, recursive: true }));
  const output = join(cwd, 'reply.json');
  const job = { cwd, prompt: 'A complete session assignment' };
  const result = await codexSession(job, output, (program, args, options) => {
    assert.equal(program, 'codex');
    assert.equal(options.cwd, cwd);
    assert.deepEqual(args, ['exec', '--sandbox', 'workspace-write', '--output-last-message', output, '-']);
    return spawn(process.execPath, ['-e', `
      const fs = require('node:fs');
      const prompt = fs.readFileSync(0, 'utf8');
      fs.writeFileSync(process.argv[1], JSON.stringify({ prompt, status: 'blocked' }));
    `, output], options);
  });
  assert.deepEqual(result, { prompt: job.prompt, status: 'blocked' });
  await assert.rejects(codexSession(job, output, (_, args, options) =>
    spawn(process.execPath, ['-e', 'process.exit(3)'], options)), /exited 3/);
});

test('CLI workers leave changes for scoped feature commits and out-of-scope files stop the group', async t => {
  const { state, store } = fixture(t);
  const result = await runSessions(state, store, async job => {
    writeFileSync(join(job.cwd, job.id === 'STOCK' ? 'STOCK.txt' : 'another-task.txt'), 'change');
    return { ticket: job.ticket, status: 'prepared', evidence: 'Local checks passed' };
  });
  assert.equal(result.action, 'blocked');
  assert.match(result.blocked[0].reason, /outside the scope/);
  assert.match(git(state.tasks[0].cwd, 'log', '-1', '--format=%B'), /Closes #1/);
  assert.equal(head(state.tasks[1].cwd), state.base);
});
