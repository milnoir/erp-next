#!/usr/bin/env node
// Create a private draft once. The interview agent edits it incrementally between turns.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const [, , slug, extra] = process.argv;
if (!slug || extra || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
  console.error('Usage: node scripts/interview.mjs <client-slug>');
  process.exit(1);
}
const folder = join(homedir(), '.erp-next', 'interviews', slug);
const draft = join(folder, 'CAHIER-DES-CHARGES.md');
const manifest = join(folder, 'approved', 'brand.json');
const resume = existsSync(draft);
mkdirSync(join(folder, 'approved'), { recursive: true, mode: 0o700 });
if (!resume) {
  const template = readFileSync(new URL('../docs/CAHIER-DES-CHARGES.md', import.meta.url), 'utf8');
  const content = template.slice(template.indexOf('## Entreprise'), template.indexOf('## Lancement')).trim();
  if (!content.startsWith('## Entreprise')) throw Error('Check the interview template sections');
  writeFileSync(draft, `# Cahier des charges ERP — ${slug}

**État** · Entretien en cours

${content}

## Suivi de l’entretien

- Prochaine question à poser
- Décisions et documents en attente
- Validation du périmètre et de l’identité visuelle
`, { flag: 'wx', mode: 0o600 });
}
if (!existsSync(manifest)) {
  const initial = { projectSlug: slug, status: 'unasked', light: {}, dark: {}, guidance: [] };
  writeFileSync(manifest, JSON.stringify(initial, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
}
console.log(JSON.stringify({ resume, draft, manifest }, null, 2));
