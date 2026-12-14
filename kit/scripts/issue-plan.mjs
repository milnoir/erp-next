// Shared by the offline kickoff preview and the client's live dispatcher.
import { complexities, complexity } from './model-routing.mjs';
export const priorities = ['P0 · Urgent', 'P1 · Haute', 'P2 · Normale', 'P3 · Basse'];
export const types = ['Bug', 'Amélioration', 'Nouveauté', 'Contenu', 'Technique'];
export const zones = ['Site public', 'CRM', 'API & intégrations', 'Paiements', 'Notifications'];
export const clarification = 'À clarifier';
export const statuses = ['Nouveau', 'Prêt', 'En cours', 'Sur staging', 'En prod'];

const string = value => typeof value === 'string' && value.trim() === value && value.length > 0;
function list(value, field, empty = false) {
  if (!Array.isArray(value) || (!empty && !value.length) || !value.every(string) || new Set(value).size !== value.length)
    throw Error(`Invalid or missing ${field}. Use a list of distinct strings.`);
}

export function validate(plan) {
  const { issues, requirements, milestones, maxAgents } = plan;
  if ('maxAgents' in plan && (!Number.isSafeInteger(maxAgents) || maxAgents < 1)) throw Error('Invalid maxAgents');
  list(milestones, 'milestones');
  const validId = id => string(id) && /^[A-Z][A-Z0-9]*(?:-[A-Z0-9]+)*$/.test(id);
  if (!requirements || !Object.keys(requirements).length ||
      !Object.entries(requirements).every(([id, summary]) => validId(id) && string(summary)))
    throw Error('Give each requirement a stable ID and summary');
  if (!Array.isArray(issues) || !issues.length) throw Error('Missing issues');
  const byId = new Map(), covered = new Set(), titles = new Set();
  for (const job of issues) {
    const { id } = job;
    if (!validId(id) || byId.has(id)) throw Error(`Invalid or duplicate issue ID ${id}`);
    if ('complexity' in job && !complexities.includes(job.complexity)) throw Error(`Invalid complexity for ${id}`);
    byId.set(id, job);
    for (const field of ['title', 'request', 'context', 'category'])
      if (!string(job[field])) throw Error(`${id} needs ${field}`);
    if (titles.has(job.title)) throw Error(`Duplicate issue title for ${id}`);
    titles.add(job.title);
    for (const field of ['requirements', 'tasks', 'acceptance', 'tests', 'writes', 'zones'])
      list(job[field], `${id}.${field}`);
    list(job.dependsOn, `${id}.dependsOn`, true);
    list(job.locks ?? [], `${id}.locks`, true);
    if (!string(job.priority) || !/^P[0-3]$/.test(job.priority) || !types.includes(job.type) || !milestones.includes(job.milestone) ||
        job.zones.some(zone => !zones.includes(zone)) || ('hold' in job && !string(job.hold)))
      throw Error(`Check priority, type, zones, milestone and hold for ${id}`);
    for (const ref of job.requirements) {
      if (!Object.hasOwn(requirements, ref)) throw Error(`${id} cites unknown requirement ${ref}`);
      covered.add(ref);
    }
    for (const path of job.writes) {
      if (/[\\:*?"<>|\[\]{}\r\n]/.test(path) || path.split('/').some(part => ['', '.', '..'].includes(part)))
        throw Error(`${id} needs a repository path without wildcards or trailing slash: ${path}`);
    }
  }
  for (const ref of Object.keys(requirements))
    if (!covered.has(ref)) throw Error(`Uncovered requirement ${ref}`);
  const ordered = [], visited = new Set(), visiting = new Set();
  function visit(job) {
    if (visited.has(job.id)) return;
    if (visiting.has(job.id)) throw Error(`Dependency cycle: ${[...visiting, job.id].join(' → ')}`);
    visiting.add(job.id);
    for (const id of job.dependsOn) {
      const parent = byId.get(id);
      if (!parent) throw Error(`${job.id} depends on unknown issue ${id}`);
      if (milestones.indexOf(parent.milestone) > milestones.indexOf(job.milestone))
        throw Error(`${job.id} depends on a later milestone (${id})`);
      visit(parent);
    }
    visiting.delete(job.id);
    visited.add(job.id);
    ordered.push(job);
  }
  issues.forEach(visit);
  return ordered;
}

export function conflict(a, b) {
  const normalize = key => key.normalize().toLowerCase();
  const paths = b.writes.map(normalize);
  const locks = (b.locks ?? []).map(normalize);
  return a.writes.map(normalize).find(p => paths.some(q => p === q || p.startsWith(q + '/') || q.startsWith(p + '/')))
    || (a.locks ?? []).map(normalize).find(key => locks.includes(key));
}

// Ready is a dependency decision. Capacity and exclusive writes only affect dispatch.
export function select(ready, active, limit = Infinity) {
  const start = [], waiting = [];
  for (const job of [...ready].sort((a, b) => a.priority.localeCompare(b.priority))) {
    const busy = [...active, ...start];
    const other = busy.find(entry => conflict(job, entry));
    if (other) waiting.push({ id: job.id, reason: `${conflict(job, other)} in use by ${other.id}` });
    else if (busy.length >= limit) waiting.push({ id: job.id, reason: 'capacity' });
    else start.push(job);
  }
  return { start, waiting };
}

export function preview(plan) {
  validate(plan);
  const done = new Set(), waves = [], blocked = [];
  for (const milestone of plan.milestones) {
    let pending = plan.issues.filter(job => job.milestone === milestone);
    while (pending.length) {
      const ready = pending.filter(job => !job.hold && job.dependsOn.every(id => done.has(id)));
      const { start, waiting } = select(ready, [], plan.maxAgents);
      if (!start.length) {
        for (const job of pending)
          blocked.push({ id: job.id, reason: job.hold ?? job.dependsOn.filter(id => !done.has(id)) });
        break;
      }
      const ids = start.map(job => job.id);
      waves.push({ milestone, parallel: ids, waiting });
      ids.forEach(id => done.add(id));
      pending = pending.filter(job => !done.has(job.id));
    }
  }
  return { waves, blocked };
}

const marker = id => `<!-- erp-next:${id} -->`;
export const labels = job => [priorities[Number(job.priority[1])], 'Type · ' + job.type,
  ...job.zones.map(zone => 'Zone · ' + zone), ...(job.hold ? [clarification] : [])];

export function issueBody(job, numbers) {
  const checklist = items => items.map(text => '- [ ] ' + text).join('\n');
  const blockers = job.dependsOn.map(id => '#' + numbers.get(id)).join(', ');
  return [
    marker(job.id), '## Demande', job.request, '## Contexte', job.context,
    'Exigences du cahier des charges · ' + job.requirements.join(', '),
    'Complexité estimée · ' + ({ simple: 'simple', standard: 'standard', complex: 'complexe', critical: 'critique' })[complexity(job)],
    '## Dépendances', blockers || 'Aucune',
    ...(job.hold ? ['En attente au lancement · ' + job.hold] : []),
    '## Tâches', checklist(job.tasks), '## Terminé quand', checklist(job.acceptance),
    '## Vérification', checklist(job.tests),
    'Une session indépendante teste les changements ensemble. Toute correction repasse en test avant validation sur staging.',
    '## Périmètre',
    job.writes.map(path => '- ' + path).join('\n'),
    ...(job.locks?.length ? ['Ressources exclusives · ' + job.locks.join(', ')] : [])
  ].join('\n\n');
}
