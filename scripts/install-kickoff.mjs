#!/usr/bin/env node
// Personal entry points follow this checkout so later edits need no reinstall.
// node scripts/install-kickoff.mjs [--interview-only] [--force]
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const marker = '<!-- installed by erp-next/scripts/install-kickoff.mjs -->';
const path = root.split('\\').join('/');
const codex = process.env.CODEX_HOME || join(homedir(), '.codex');
const claude = join(homedir(), '.claude');
const entries = [[codex, 'erp-next-interview'], [claude, 'erp-next-interview']];
if (!process.argv.includes('--interview-only')) entries.push([claude, 'erp-next-kickoff']);

const updates = entries.map(([home, name]) => {
  const target = join(home, 'skills', name, 'SKILL.md');
  const canonical = readFileSync(join(root, '.agents', 'skills', name, 'SKILL.md'), 'utf8');
  const frontmatter = canonical.match(/^---\r?\n[\s\S]*?\r?\n---\r?\n/)[0];
  if (existsSync(target) && !readFileSync(target, 'utf8').includes(marker) && !process.argv.includes('--force'))
    throw Error(`Existing personal skill at ${target}. Use --force only to replace it deliberately.`);
  const instructions = name === 'erp-next-interview'
    ? 'Use the local checkout. If missing, ask for its location. Treat any argument as a client name or slug.'
    : `If missing, clone it with \`gh repo clone milnoir/erp-next <workspace>/erp-next\`.
Update with \`git -C <erp-next> pull --ff-only\`. On Windows, for a Git SSL certificate
error use \`git -C <erp-next> config http.sslbackend schannel\` and retry.`;
  const content = `${frontmatter}${marker}

# ${name}

Locate ERP Next in \`ERP_NEXT_DIR\` or at \`${path}\`.
${instructions}

Read and follow \`<erp-next>/.agents/skills/${name}/SKILL.md\`. Resolve relative links
from that file. Run ERP Next scripts from its checkout.
`;
  return { target, content };
});
for (const { target, content } of updates) {
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, content);
  console.log(`✓ Installed ${target}`);
}
console.log('Open a new session. Use $erp-next-interview in Codex or /erp-next-interview in Claude Code.');
