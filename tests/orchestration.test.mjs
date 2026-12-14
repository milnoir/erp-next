import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { run } from '../kit/scripts/orchestrate.mjs';
import { statuses, preview, select } from '../kit/scripts/issue-plan.mjs';

const load = path => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const example = () => load('../docs/issue-plan.example.json');
const { values } = load('./starter/values.json');

test('kickoff covers each requirement and orders independent work before integration', () => {
  const plan = example();
  assert.deepEqual(run('plan', plan), {
    waves: [{ milestone: 'v1', parallel: ['STOCK', 'SEUIL'], waiting: [] },
      { milestone: 'v1', parallel: ['ALERTE'], waiting: [] }],
    blocked: [{ id: 'IMPORT', reason: plan.issues[3].hold }]
  });
  plan.issues[1].hold = 'Question';
  assert.deepEqual(preview(plan).blocked.find(b => b.id === 'ALERTE').reason, ['SEUIL']);
});

test('rejects unsafe plans before GitHub calls', () => {
  for (const [change, error] of [
    [p => p.issues[0].dependsOn.push('ALERTE'), /cycle/],
    [p => p.issues[0].dependsOn.push('OTHER'), /unknown issue/],
    [p => delete p.issues[0].dependsOn, /dependsOn/],
    [p => p.issues[0].id = 'SEUIL', /duplicate/],
    [p => p.issues[0].writes.push('../outside'), /repository path/],
    [p => p.issues[0].requirements.push('CDC-99'), /unknown requirement/],
    [p => p.issues.pop(), /Uncovered/],
    [p => p.issues[0].tests = [], /tests/],
    [p => { p.milestones.push('v2'); p.issues[0].milestone = 'v2'; }, /later milestone/],
    [p => p.issues[0].complexity = 'impossible', /complexity/],
    [p => p.maxAgents = 0, /maxAgents/]
  ]) {
    const plan = example();
    change(plan);
    assert.throws(() => run('setup', plan, values, null, () => assert.fail('GitHub called')), error);
  }
});

test('capacity, priority, paths and shared resources constrain dispatch', () => {
  const [a, b, c] = example().issues;
  c.priority = 'P0';
  assert.deepEqual(select([a, b, c], [], 2).start, [c, a]);
  assert.deepEqual(select([a, c], [b], 2).start, [c]);
  a.writes = ['Includes/Stock'];
  assert.deepEqual(select([b, c], [a], 3).start, []);
  a.writes = ['includes/StockList'];
  a.locks = b.locks = ['schema'];
  assert.deepEqual(select([a, b, c], [], 3).start, [c, a]);
});

// Stub the CLI transport only. Exercise the same URL, field ID, pagination and POST handling as the client.
function fixture(plan = example()) {
  const issues = [], cards = [], links = new Map(), labels = [], milestones = [], writes = [];
  const fields = [['Status', statuses], ['Catégorie', ['Stock']]].map(([name, options]) => ({
    name, id: 'field-' + name, options: options.map(value => ({ name: value, id: 'option-' + value }))
  }));
  const snapshot = (args, data) => {
    const arg = flag => args[args.indexOf(flag) + 1];
    if (args[0] === 'repo') return { nameWithOwner: values.GITHUB_REPO, isPrivate: true };
    if (args[0] === 'project') {
      const cmd = args[1];
      if (cmd === 'view') return { id: 'board', title: values.BOARD_TITLE };
      if (cmd === 'field-list') return { fields, totalCount: fields.length };
      if (cmd === 'item-list') return { items: cards, totalCount: cards.length };
      writes.push(cmd);
      if (cmd === 'item-add') {
        const card = { id: 'card-' + cards.length, content: { url: arg('--url') }, status: 'Nouveau' };
        cards.push(card);
        return card;
      }
      assert.equal(cmd, 'item-edit');
      assert.equal(arg('--project-id'), 'board');
      const field = fields.find(f => f.id === arg('--field-id'));
      const card = cards.find(c => c.id === arg('--id'));
      card[field.name.toLowerCase()] = field.options.find(o => o.id === arg('--single-select-option-id')).name;
      return card;
    }
    assert.equal(args[0], 'api');
    if (args[1] === 'graphql') {
      const { query, variables: { input, ids } } = data;
      if (input) {
        writes.push('fields');
        const options = input.singleSelectOptions.map(o => ({ ...o, id: o.id || 'option-' + o.name }));
        if (query.includes('updateProjectV2Field')) {
          assert.equal(input.fieldId, fields[0].id);
          fields[0].options = options;
        } else {
          assert.ok(query.includes('createProjectV2Field'));
          fields.push({ name: input.name, id: 'field-' + input.name, options });
        }
        return { data: {} };
      }
      assert.match(query, /blockedBy/);
      return { data: { nodes: ids.map(id => {
        const issue = issues.find(i => i.node_id === id);
        const nodes = links.get(issue.number).map(link => ({ id: link.node_id, url: link.html_url,
          state: link.state.toUpperCase(), stateReason: link.state_reason?.toUpperCase() }));
        return { id, blockedBy: { pageInfo: { hasNextPage: false }, nodes } };
      }) } };
    }
    const endpoint = args.find(s => s.startsWith('repos/'));
    assert.ok(endpoint.startsWith('repos/' + values.GITHUB_REPO + '/'));
    const [, , , resource, number, action, sub] = endpoint.split('?')[0].split('/');
    const issue = issues.find(it => it.number === Number(number));
    if (data) {
      writes.push(endpoint);
      assert.equal(arg('--input'), '-');
      if (resource === 'labels') { labels.push(data); return data; }
      if (resource === 'milestones') {
        const result = { ...data, number: milestones.length + 5, state: 'open' };
        milestones.push(result);
        return result;
      }
      if (action === 'assignees') {
        issue.assignees = data.assignees.map(login => ({ login }));
        return issue;
      }
      if (action === 'dependencies') {
        assert.equal(sub, 'blocked_by');
        const parent = issues.find(it => it.id === data.issue_id);
        assert.ok(parent, 'GitHub expects database ID, not issue number');
        links.get(issue.number).push(parent);
        return parent;
      }
      assert.equal(resource, 'issues');
      const n = 24 + issues.length;
      const created = { ...data, id: 6000 + n, node_id: 'item-' + n, number: n, html_url: 'https://example.test/issues/' + n,
        state: 'open', assignees: [], labels: labels.filter(label => data.labels.includes(label.name)),
        milestone: milestones.find(m => m.number === data.milestone) };
      issues.push(created);
      links.set(n, []);
      return created;
    }
    assert.ok(args.includes('--slurp') && args.includes('--paginate'));
    if (action === 'dependencies') return [links.get(issue.number)];
    const rows = { issues, labels, milestones }[resource];
    return [rows.slice(0, 1), rows.slice(1)];
  };
  const call = (args, data) => structuredClone(snapshot(args, data));
  const execute = (command, id) => run(command, plan, values, id, call);
  return { issues, cards, links, writes, fields, execute, call, milestones };
}

test('preview and live dispatch offer every independent issue without a default ceiling', () => {
  const plan = example();
  for (const id of ['A', 'B', 'C', 'D']) plan.issues.push({ ...plan.issues[0], id, title: id, writes: [id] });
  const ids = ['STOCK', 'SEUIL', 'A', 'B', 'C', 'D'];
  assert.deepEqual(preview(plan).waves[0].parallel, ids);
  const f = fixture(plan);
  assert.deepEqual(f.execute('setup').start.map(j => j.id), ids);
  assert.match(f.issues[1].body, /Complexité estimée · simple/);
  for (const id of ids) assert.equal(f.execute('claim', id).claimed.id, id);
  assert.equal(f.execute('next').owned.length, ids.length);
  assert.deepEqual(preview({ ...plan, maxAgents: 2 }).waves[0].parallel, ids.slice(0, 2));
});

test('sets up French issues, native blockers and cards once, even after partial failure', () => {
  const plan = example();
  plan.issues.unshift(plan.issues.splice(2, 1)[0]);
  const f = fixture(plan);
  assert.throws(() => run('setup', plan, values, null, (args, data) => {
    if (args[1] === 'item-add' && f.issues.length === 3) throw Error('offline');
    return f.call(args, data);
  }), /offline/);
  f.execute('setup');
  assert.equal(f.issues.length, 4);
  assert.equal(f.cards.length, 4);
  assert.deepEqual(f.cards.map(c => c.status), ['Prêt', 'Prêt', 'Nouveau', 'Nouveau']);
  assert.ok(f.cards.every(c => c['catégorie'] === 'Stock'));
  assert.deepEqual(f.links.get(26).map(i => i.number), [24, 25]);
  assert.match(f.issues[2].body, /#24, #25/);
  assert.match(f.issues[2].body, /## Terminé quand\n\n- \[ \]/);
  assert.equal(f.issues[2].milestone.title, 'v1');
  assert.ok(f.issues[3].labels.some(l => l.name === 'À clarifier'));
  f.writes.length = 0;
  f.execute('setup');
  assert.deepEqual(f.writes, []);
});

test('claim is exclusive, partial delivery waits, staging unlocks, a cancelled issue blocks again', () => {
  const f = fixture();
  f.execute('setup');
  assert.equal(f.execute('claim', 'STOCK').claimed.number, 24);
  assert.throws(() => f.execute('claim', 'STOCK'), /not dispatchable/);
  f.execute('claim', 'SEUIL');
  const claims = f.execute('next');
  assert.deepEqual(claims.owned.map(issue => [issue.id, issue.number]), [['STOCK', 24], ['SEUIL', 25]]);
  assert.deepEqual(claims.delivered, []);
  f.cards[0].status = 'Sur staging';
  assert.deepEqual(f.execute('next').start, []);
  f.cards[1].status = 'En prod';
  Object.assign(f.issues[1], { state: 'closed', state_reason: 'completed' });
  f.writes.length = 0;
  const delivered = f.execute('next');
  assert.deepEqual(delivered.delivered, ['STOCK', 'SEUIL']);
  assert.deepEqual(delivered.needsRefresh, [{ id: 'ALERTE', status: 'Prêt' }]);
  assert.deepEqual(f.writes, []);
  assert.deepEqual(f.execute('refresh').start.map(job => job.id), ['ALERTE']);
  f.issues[1].state_reason = 'not_planned';
  assert.throws(() => f.execute('claim', 'ALERTE'), /not dispatchable/);
  f.execute('refresh');
  assert.equal(f.cards[2].status, 'Nouveau');
  f.issues[3].labels = f.issues[3].labels.filter(l => l.name !== 'À clarifier');
  assert.deepEqual(f.execute('refresh').start.map(job => job.id), ['IMPORT']);
});

test('respects extra live blockers, missing links, live assignments, open milestones and scope', () => {
  const plan = example();
  plan.milestones.push('v2');
  plan.issues[3].milestone = 'v2';
  delete plan.issues[3].hold;
  const f = fixture(plan);
  f.execute('setup');
  f.links.get(24).push(f.issues[3]);
  f.issues[1].assignees.push({ login: 'somebody' });
  assert.deepEqual(f.execute('refresh').start, []);
  f.cards[0].status = f.cards[1].status = 'Sur staging';
  f.links.get(26).pop();
  assert.deepEqual(f.execute('refresh').start, []);
  f.milestones[0].state = 'closed';
  assert.deepEqual(f.execute('refresh').start.map(job => job.id), ['IMPORT']);
  f.cards.push({ status: 'En cours', content: { url: 'unplanned' } });
  assert.throws(() => f.execute('claim', 'IMPORT'), /unplanned/);
});

test('refuses wrong project, unknown categories, duplicate markers and missing cards', () => {
  const plan = example();
  const f = fixture(plan);
  assert.throws(() => run('setup', plan, { ...values, GITHUB_REPO: 'example/another' }, null, f.call), /repository/);
  plan.issues[0].category = 'Missing';
  assert.throws(() => f.execute('setup'), /Missing board option/);
  assert.deepEqual(f.writes, []);
  plan.issues[0].category = 'Stock';
  f.execute('setup');
  f.issues.push(f.issues[1]);
  assert.throws(() => f.execute('setup'), /Duplicate kickoff/);
  f.issues.pop();
  f.cards.pop();
  assert.throws(() => f.execute('next'), /Missing issue/);
});

test('configures the fresh project and preserves default option IDs on retry', () => {
  const f = fixture();
  f.fields.pop();
  f.fields[0].options = ['Done', 'Todo', 'In Progress'].map(name => ({ name, id: name }));
  f.execute('setup');
  assert.deepEqual(f.fields[0].options.map(o => o.name), statuses);
  assert.equal(f.fields[0].options[4].id, 'Done');
  assert.equal(f.fields[0].options[2].id, 'In Progress');
  assert.deepEqual(f.fields[1].options.map(o => o.name), ['Stock', 'Organisation du travail', 'Autres']);
  f.writes.length = 0;
  f.execute('setup');
  assert.deepEqual(f.writes, []);
});

test('an incomplete GitHub dependency response stops a claim before any writes', () => {
  const plan = example();
  const f = fixture(plan);
  f.execute('setup');
  f.writes.length = 0;
  assert.throws(() => run('claim', plan, values, 'STOCK', (args, data) =>
    args[1] === 'graphql' ? { data: { nodes: [] } } : f.call(args, data)), /Cannot verify/);
  assert.deepEqual(f.writes, []);
});

test('shared paths stay queued until the active branch reaches staging, including across setup retries', () => {
  const plan = example();
  plan.issues[1].writes.push('includes/Stock');
  const f = fixture(plan);
  f.execute('setup');
  f.execute('claim', 'STOCK');
  f.writes.length = 0;
  assert.throws(() => f.execute('claim', 'SEUIL'), /not dispatchable/);
  const result = f.execute('setup');
  assert.deepEqual(result.active, ['STOCK']);
  assert.equal(result.waiting[0].id, 'SEUIL');
  assert.deepEqual(f.writes, []);
  f.cards[0].status = 'Sur staging';
  assert.equal(f.execute('claim', 'SEUIL').claimed.number, 25);
});
