#!/usr/bin/env node
/* Install /erp-next-kickoff as a personal Claude Code skill, so it works from any folder,
   including an empty one for a brand-new project. The installed file only points back to this
   repository, so later changes to the kickoff need no reinstall.

   node scripts/install-kickoff.mjs [--force] */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const target = join(homedir(), '.claude', 'skills', 'erp-next-kickoff', 'SKILL.md');
const marker = '<!-- installed by erp-next/scripts/install-kickoff.mjs -->';
const canonical = readFileSync(join(root, '.agents', 'skills', 'erp-next-kickoff', 'SKILL.md'), 'utf8');
const frontmatter = canonical.match(/^---\n[\s\S]*?\n---\n/)[0];
const path = root.split('\\').join('/');

const content = `${frontmatter}${marker}

# ERP Next kickoff (personal entry point)

1. Locate ERP Next, in this order:
   - the folder in the \`ERP_NEXT_DIR\` environment variable;
   - \`${path}\` (where it was installed from);
   - otherwise clone it: \`gh repo clone milnoir/erp-next <workspace>/erp-next\`.
2. Update it: \`git -C <erp-next> pull --ff-only\`. On Windows, if Git reports an SSL
   certificate error, run \`git -C <erp-next> config http.sslbackend schannel\` and retry.
3. Read and follow \`<erp-next>/.agents/skills/erp-next-kickoff/SKILL.md\`. Run its scripts from
   \`<erp-next>\`.
`;

if (existsSync(target) && !readFileSync(target, 'utf8').includes(marker) && !process.argv.includes('--force')) {
  console.error(`✗ ${target} exists and was not installed by this script. Use --force to replace it.`);
  process.exit(1);
}
mkdirSync(dirname(target), { recursive: true });
writeFileSync(target, content);
console.log(`✓ Installed the personal skill: ${target}`);
console.log('  Start a new project from any folder with /erp-next-kickoff (restart open Claude sessions to see it).');
