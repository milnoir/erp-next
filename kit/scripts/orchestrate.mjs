#!/usr/bin/env node
// Run from the client repository. Only "plan" works without GitHub or a project record.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, realpathSync, mkdirSync, rmdirSync } from 'node:fs';
import { actions, answer, archived, begin, finish, journal, prepare, report, retest, retry, started } from './sessions.mjs';
import { runSessions } from './session-runner.mjs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { clarification, issueBody, labels, preview, priorities, select, statuses, types, validate, zones } from './issue-plan.mjs';

function gh(args, payload) {
  const raw = execFileSync('gh', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024,
    input: payload && JSON.stringify(payload), stdio: ['pipe', 'pipe', 'inherit'] });
  return raw.trim() ? JSON.parse(raw) : null;
}

function github(values, call) {
  const { GITHUB_REPO: repo, GITHUB_OWNER: owner, BOARD_NUMBER, BOARD_TITLE } = values;
  const current = call(['repo', 'view', '--json', 'nameWithOwner,isPrivate']);
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo) || !/^[1-9]\d*$/.test(BOARD_NUMBER) ||
      repo.split('/')[0] !== owner || current.nameWithOwner !== repo || !current.isPrivate)
    throw Error('Check the current private repository against erp-next.json');
  const project = (cmd, ...args) => call(['project', cmd, String(BOARD_NUMBER), '--owner', owner, '--format', 'json', ...args]);
  const board = project('view');
  if (!board.id || board.title !== BOARD_TITLE) throw Error('Check the board in erp-next.json');
  const collection = (cmd, key) => {
    const data = project(cmd, '--limit', '1000');
    if (data[key].length < data.totalCount) throw Error('Incomplete GitHub project response');
    return data[key];
  };
  let fields = collection('field-list', 'fields');
  const graphql = (query, variables) => {
    const result = call(['api', 'graphql', '--method', 'POST', '--input', '-'], { query, variables });
    if (result.errors?.length || !result.data) throw Error('Incomplete GitHub GraphQL response');
    return result.data;
  };
  // Only initialize defaults on a newly created, empty board. Never replace custom fields on retry.
  function initFields(plan) {
    const status = fields.find(f => f.name === 'Status');
    const defaults = ['todo', 'in progress', 'done'];
    if (status?.options?.length === 3 && status.options.every(o => defaults.includes(o.name.toLowerCase()))) {
      const colors = ['GRAY', 'BLUE', 'YELLOW', 'PURPLE', 'GREEN'];
      const previous = ['todo', null, 'in progress', null, 'done'];
      const singleSelectOptions = statuses.map((name, i) => ({
        name, color: colors[i], description: '',
        id: status.options.find(o => o.name.toLowerCase() === previous[i])?.id
      }));
      graphql(`mutation($input: UpdateProjectV2FieldInput!) {
        updateProjectV2Field(input: $input) { clientMutationId }
      }`, { input: { fieldId: status.id, singleSelectOptions } });
    }
    if (!fields.some(field => field.name === 'Catégorie')) {
      const names = new Set([...plan.issues.map(job => job.category), 'Organisation du travail', 'Autres']);
      graphql(`mutation($input: CreateProjectV2FieldInput!) {
        createProjectV2Field(input: $input) { clientMutationId }
      }`, { input: { projectId: board.id, name: 'Catégorie', dataType: 'SINGLE_SELECT',
        singleSelectOptions: [...names].map(name => ({ name, color: 'BLUE', description: '' })) } });
    }
    fields = collection('field-list', 'fields');
  }
  const option = (name, value) => {
    const field = fields.find(f => f.name === name);
    const id = field?.options?.find(o => o.name === value)?.id;
    if (!field?.id || !id) throw Error(`Missing board option ${name} / ${value}`);
    return [field.id, id];
  };
  const list = path => call(['api', '--paginate', '--slurp', `repos/${repo}/${path}${path.includes('?') ? '&' : '?'}per_page=100`]).flat();
  const post = (path, data) => call(['api', `repos/${repo}/${path}`, '--method', 'POST', '--input', '-'], data);
  return {
    list, post, option, initFields,
    // Fetch dependencies in batches so each worker claim doesn't require a process per issue.
    blockers(issues) {
      const byId = new Map();
      for (let offset = 0; offset < issues.length; offset += 50) {
        const batch = issues.slice(offset, offset + 50);
        const { nodes } = graphql(`query($ids: [ID!]!) {
          nodes(ids: $ids) { ... on Issue { id blockedBy(first:100) {
            pageInfo { hasNextPage } nodes { id url state stateReason }
          } } }
        }`, { ids: batch.map(issue => issue.node_id) });
        for (const issue of batch) {
          const links = nodes.find(n => n?.id === issue.node_id)?.blockedBy;
          if (!links) throw Error(`Cannot verify blockers for #${issue.number}`);
          const parents = links.pageInfo.hasNextPage ? list(blockersPath(issue)) :
            links.nodes.map(link => ({ node_id: link.id, html_url: link.url,
              state: link.state.toLowerCase(), state_reason: link.stateReason?.toLowerCase() }));
          byId.set(issue.node_id, parents);
        }
      }
      return byId;
    },
    add: url => project('item-add', '--url', url),
    cards: () => collection('item-list', 'items').map(item => ({
      id: item.id, url: item.content?.url, status: item.status, category: item['catégorie'] ?? item['Catégorie']
    })),
    set(card, name, value) {
      const [field, id] = option(name, value);
      call(['project', 'item-edit', '--project-id', board.id, '--id', card.id, '--field-id', field,
        '--single-select-option-id', id, '--format', 'json']);
    }
  };
}

function issuesById(plan, issues) {
  const result = new Map();
  for (const issue of issues) {
    if (issue.pull_request) continue;
    const id = issue.body?.split(/\r?\n/, 1)[0].match(/^<!-- erp-next:([A-Z0-9-]+) -->$/)?.[1];
    if (!id) continue;
    if (result.has(id)) throw Error(`Duplicate kickoff marker ${id}`);
    result.set(id, issue);
  }
  for (const job of plan.issues) {
    if (!result.has(job.id) && issues.some(issue => !issue.pull_request && issue.title === job.title))
      throw Error(`Check existing issue titled "${job.title}" before creating ${job.id}`);
  }
  return result;
}

const blockersPath = issue => `issues/${issue.number}/dependencies/blocked_by`;
function setup(plan, ordered, api, issues, cards, milestones) {
  const existing = new Set(api.list('labels').map(label => label.name));
  const palette = [
    ...priorities.map((name, i) => [name, ['b60205', 'd93f0b', 'fbca04', 'bfdadc'][i]]),
    ...types.map(name => ['Type · ' + name, '1d76db']),
    ...zones.map(name => ['Zone · ' + name, '5319e7']), [clarification, 'fef2c0']
  ];
  for (const [name, color] of palette) if (!existing.has(name)) api.post('labels', { name, color });
  for (const title of plan.milestones)
    if (!milestones.some(m => m.title === title)) milestones.push(api.post('milestones', { title }));

  const numbers = new Map();
  for (const job of ordered) {
    let issue = issues.get(job.id);
    if (!issue) {
      const milestone = milestones.find(m => m.title === job.milestone);
      if (milestone.state !== 'open') throw Error(`Cannot create ${job.id} in a closed milestone`);
      const body = issueBody(job, numbers);
      issue = api.post('issues', { title: job.title, body, labels: labels(job), milestone: milestone.number });
      if (issue.body !== body || issue.title !== job.title || issue.milestone?.number !== milestone.number ||
          labels(job).some(name => !issue.labels.some(l => l.name === name)))
        throw Error(`Check content, milestone and labels for #${issue.number}`);
      issues.set(job.id, issue);
    }
    numbers.set(job.id, issue.number);
    if (issue.state !== 'open') continue;
    if (!cards.some(c => c.url === issue.html_url)) api.add(issue.html_url);
    if (!job.dependsOn.length) continue;
    const path = blockersPath(issue);
    const linked = api.list(path);
    for (const id of job.dependsOn) {
      const parent = issues.get(id);
      if (!linked.some(link => link.id === parent.id)) api.post(path, { issue_id: parent.id });
    }
  }
  for (const card of api.cards()) {
    const job = ordered.find(j => issues.get(j.id).html_url === card.url);
    if (job && !card.category && issues.get(job.id).state === 'open') api.set(card, 'Catégorie', job.category);
  }
}

function delivered(issue, card) {
  return (issue.state === 'closed' && issue.state_reason === 'completed' && card?.status === 'En prod')
    || (issue.state === 'open' && card?.status === 'Sur staging');
}

export function run(command, plan, values, target, call = gh) {
  if (command === 'plan') return preview(plan);
  const ordered = validate(plan);
  if (!['setup', 'next', 'refresh', 'claim'].includes(command) || (command === 'claim' && !target))
    throw Error('Use plan <file>, setup, next, refresh or claim <ID>');
  const api = github(values, call);
  let cards = api.cards();
  if (command === 'setup' && !cards.length) api.initFields(plan);
  for (const status of statuses) api.option('Status', status);
  for (const job of ordered) api.option('Catégorie', job.category);
  const milestones = api.list('milestones?state=all');
  const issues = issuesById(plan, api.list('issues?state=all'));
  if (command === 'setup') {
    setup(plan, ordered, api, issues, cards, milestones);
    cards = api.cards();
  }
  const cardOf = issue => cards.find(card => card.url === issue.html_url);
  for (const job of ordered) {
    const issue = issues.get(job.id);
    if (!issue || !cardOf(issue)?.category) throw Error(`Missing issue, card or category for ${job.id}. Check setup.`);
  }
  const milestone = plan.milestones.find(title => milestones.some(m => m.title === title && m.state === 'open'));
  const blockers = api.blockers(ordered.map(job => issues.get(job.id)).filter(issue =>
    issue.state === 'open' && !delivered(issue, cardOf(issue))));
  const ready = [], active = [], blocked = [], updates = [];
  const assigned = [], owned = [], verified = [];
  for (const job of plan.issues) {
    const issue = issues.get(job.id);
    const card = cardOf(issue);
    const item = { ...job, title: issue.title, milestone: issue.milestone?.title, number: issue.number, url: issue.html_url };
    delete item.hold; // The live clarification label now controls the hold.
    if (delivered(issue, card)) {
      verified.push(job.id);
      continue;
    }
    if (card.status === 'En cours') active.push(item);
    const reasons = [];
    if (issue.state !== 'open' || (card.status && !statuses.slice(0, 3).includes(card.status))) {
      blocked.push({ id: job.id, reason: 'Review closure or board status' });
      continue;
    }
    const names = issue.labels.map(l => l.name);
    const priority = priorities.filter(label => names.includes(label));
    if (priority.length !== 1) reasons.push('Check priority');
    else item.priority = priority[0].slice(0, 2);
    if (names.includes(clarification)) reasons.push(clarification);
    if (!milestone || issue.milestone?.title !== milestone) reasons.push('Outside current milestone');
    const linked = blockers.get(issue.node_id);
    for (const id of job.dependsOn) {
      if (!linked.some(parent => parent.node_id === issues.get(id).node_id)) {
        if (command === 'setup') throw Error(`Verify the missing dependency ${job.id} → ${id}`);
        reasons.push(`Missing GitHub link to ${id}`);
      }
    }
    for (const parent of linked)
      if (!delivered(parent, cardOf(parent))) reasons.push(parent.html_url);
    if (reasons.length) blocked.push({ id: job.id, reason: reasons });
    if (card.status === 'En cours') {
      if (issue.assignees.length === 1 && issue.assignees[0].login === values.GITHUB_OWNER) owned.push(item);
      continue;
    }
    if (issue.assignees.length) {
      blocked.push({ id: job.id, reason: 'Already assigned' });
      assigned.push(item);
      continue;
    }
    const status = reasons.length ? 'Nouveau' : 'Prêt';
    if (card.status !== status) updates.push({ card, status, id: job.id });
    if (!reasons.length && (card.status === 'Prêt' || ['refresh', 'setup'].includes(command))) ready.push(item);
  }
  if (cards.some(c => c.status === 'En cours' && !active.some(item => item.url === c.url)))
    throw Error('Review unplanned work in En cours before dispatching agents');
  const { start, waiting } = select(ready, [...active, ...assigned], plan.maxAgents);
  function apply(changes) {
    for (const { card, status } of changes) api.set(card, 'Status', status);
    if (!changes.length) return;
    const actual = api.cards();
    for (const { card, status } of changes)
      if (!actual.some(c => c.id === card.id && c.status === status)) throw Error(`Verify ${card.url} before continuing`);
  }
  if (command === 'setup' || command === 'refresh') apply(updates);
  if (command === 'claim') {
    const item = start.find(job => job.id === target);
    if (!item) throw Error(`${target} is not dispatchable. Check next and refresh.`);
    const issue = issues.get(target);
    const updated = api.post(`issues/${issue.number}/assignees`, { assignees: [values.GITHUB_OWNER] });
    if (updated.assignees.length !== 1 || updated.assignees[0].login !== values.GITHUB_OWNER)
      throw Error(`Check assignment on #${issue.number}`);
    apply([{ card: cardOf(issue), status: 'En cours' }]);
    return { claimed: item };
  }
  return {
    milestone, active: active.map(item => item.id), owned, delivered: verified, start, waiting, blocked,
    [command === 'next' ? 'needsRefresh' : 'updated']: updates.map(({ id, status }) => ({ id, status })),
    issues: Object.fromEntries(ordered.map(job => [job.id, issues.get(job.id).html_url]))
  };
}

const read = path => JSON.parse(readFileSync(path, 'utf8'));

async function main(command, ...args) {
  const arity = new Map(Object.entries({
    plan: 1, setup: 0, next: 0, refresh: 0, claim: 1, begin: 1, sessions: 0, started: 2,
    report: 1, 'prepare-test': 0, 'run-codex': 0, retry: 2, answer: 2, archived: 2, retest: 1, finish: 1
  }));
  if (arity.get(command) !== args.length) throw Error('Check the command and arguments in docs/ORCHESTRATION.md');
  const [arg, detail] = args;
  if (command === 'plan') return preview(read(arg));
  const plan = read('docs/issue-plan.json');
  const values = read('erp-next.json').values;
  const store = journal();
  const board = () => run('next', plan, values);
  if (command === 'sessions' || command === 'next') {
    const state = store.read();
    if (state) return { start: [], sessions: actions(state) };
    return command === 'next' ? board() : { action: 'idle' };
  }
  mkdirSync(store.directory, { recursive: true, mode: 0o700 });
  const lock = resolve(store.directory, 'busy');
  try { mkdirSync(lock); } catch { throw Error(`Check for a running coordinator or interrupted lock at ${lock}`); }
  try {
    let state = store.read();
    if (!state) {
      if (['setup', 'claim', 'refresh'].includes(command)) return run(command, plan, values, arg);
      if (command !== 'begin') throw Error('No active group. Start with approved claims and begin.');
      state = begin(plan, board(), read(arg));
    } else {
      switch (command) {
        case 'started': started(state, arg, detail); break;
        case 'report': report(state, read(arg)); break;
        case 'prepare-test': prepare(state); break;
        case 'answer': answer(state, arg, detail); break;
        case 'archived': archived(state, arg, detail); break;
        case 'retry': retry(state, arg, detail); break;
        case 'retest': retest(state, arg); break;
        case 'run-codex': return await runSessions(state, store);
        case 'finish': {
          finish(state, board(), read(arg));
          store.save(state);
          store.archive(state);
          return { verified: state.id, milestone: state.milestone, action: 'refresh', archive: actions(state).archive };
        }
        default: throw Error('An active group must finish testing and staging first. Inspect sessions.');
      }
    }
    store.save(state);
    return actions(state);
  } finally {
    rmdirSync(lock);
  }
}

if (process.argv[1] && existsSync(process.argv[1]) && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    console.log(JSON.stringify(await main(...process.argv.slice(2)), null, 2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
