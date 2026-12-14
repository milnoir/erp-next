// The coordinator supplies a capability list from its own host, strongest first.
// Plans describe work. They never select a provider, model name or CLI options.
export const complexities = ['simple', 'standard', 'complex', 'critical'];
const efforts = ['low', 'medium', 'high', 'xhigh', 'max', 'ultra', 'persistent'];

export function complexity(issue) {
  if (issue.zones.includes('Paiements') || issue.complexity === 'critical') return 'critical';
  if (issue.zones.includes('API & intégrations') || issue.dependsOn.length > 1 ||
      issue.writes.length > 4 || issue.zones.length > 1) return 'complex';
  return issue.complexity ?? (issue.type === 'Contenu' && issue.tasks.length === 1 ? 'simple' : 'standard');
}

export function validateModels(models) {
  if (!Array.isArray(models) || models.some(m => !m || typeof m.name !== 'string' ||
      !/^[a-z0-9][a-z0-9._-]*$/i.test(m.name) || !['fast', 'general', 'strong'].includes(m.tier) ||
      !Array.isArray(m.efforts) || !m.efforts.every(e => efforts.includes(e))))
    throw Error('Check the available model names, tiers and reasoning efforts');
  return models;
}

export function route(state, job) {
  const tasks = job.role === 'test' ? state.tasks : state.tasks.filter(t => t.id === job.id);
  let level = Math.max(...tasks.map(t => complexities.indexOf(complexity(t))));
  if (job.role === 'test') level = Math.max(level, tasks.length > 1 ? 2 : 1);
  if (job.role === 'fix') level = Math.max(2, level + 1);
  if (state.round > 1 || job.recovery) level = 3;
  level = Math.min(3, level);
  const tier = ['fast', 'general', 'strong', 'strong'][level];
  const models = state.models ?? [];
  const model = models.find(m => m.tier === tier) ?? models.find(m => m.tier === 'general') ?? models[0];
  // With no exposed catalog the host applies the tier or inherits its default.
  const effort = model ? [...model.efforts].sort((a, b) =>
    Math.abs(efforts.indexOf(a) - level) - Math.abs(efforts.indexOf(b) - level))[0] : efforts[level];
  return { complexity: complexities[level], tier, model: model?.name, effort };
}
