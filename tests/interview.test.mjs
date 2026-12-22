import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { applyBrand } from '../scripts/brand.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = file => readFileSync(file, 'utf8');
function sandbox(t) {
  const home = mkdtempSync(join(tmpdir(), 'erp-interview-'));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const invoke = (...args) => spawnSync(process.execPath, args, { cwd: root, encoding: 'utf8',
    env: { ...process.env, HOME: home, USERPROFILE: home, CODEX_HOME: join(home, '.codex') } });
  const run = (...args) => {
    const result = invoke(...args);
    assert.equal(result.status, 0, result.stderr);
    return result.stdout;
  };
  const interview = slug => JSON.parse(run('scripts/interview.mjs', slug));
  return { home, invoke, run, interview };
}

test('private interview resumes answers and visual decisions by client', t => {
  const { interview, invoke } = sandbox(t);
  const first = interview('atelier-erp');
  assert.equal(first.resume, false);
  assert.equal(JSON.parse(read(first.manifest)).status, 'unasked');
  writeFileSync(first.draft, 'Confirmed requirements');
  writeFileSync(first.manifest, '{"status":"pending"}');
  const again = interview('atelier-erp');
  assert.ok(again.resume);
  assert.equal(read(again.draft), 'Confirmed requirements');
  assert.equal(JSON.parse(read(again.manifest)).status, 'pending');
  const other = interview('librairie');
  assert.ok(!read(other.draft).includes('Confirmed requirements'));
  assert.equal(JSON.parse(read(other.manifest)).projectSlug, 'librairie');
  assert.notEqual(invoke('scripts/interview.mjs', '../client').status, 0);
});

test('personal shortcuts work from another directory and preserve unrelated skills', t => {
  const { home, run, invoke } = sandbox(t);
  run('scripts/install-kickoff.mjs');
  for (const [host, command] of [['.codex', 'interview'], ['.claude', 'interview'], ['.claude', 'kickoff']]) {
    const file = join(home, host, 'skills', 'erp-next-' + command, 'SKILL.md');
    assert.ok(read(file).includes(root.replaceAll('\\', '/').replace(/\/$/, '')));
  }
  const existing = join(home, '.claude/skills/erp-next-interview/SKILL.md');
  writeFileSync(existing, 'personal');
  assert.notEqual(invoke('scripts/install-kickoff.mjs').status, 0);
  assert.equal(read(existing), 'personal');
});

const light = { accent: '#205746', 'accent-hover': '#153E32', 'on-accent': '#FFFFFF' };
const dark = { accent: '#94D6B9', 'accent-hover': '#ACE6CB', 'on-accent': '#102E26' };

test('kickoff applies an approved identity and leaves private files behind', t => {
  const { home, run, interview } = sandbox(t);
  const { manifest } = interview('atelier-erp');
  const folder = dirname(manifest);
  const project = join(home, 'workspace');
  writeFileSync(join(folder, 'notes.md'), 'private');
  writeFileSync(join(folder, 'logo.svg'), '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><circle cx="4" cy="4" r="4"/></svg>');
  writeFileSync(join(folder, 'font.woff2'), readFileSync(join(root, 'upstream/triplan/assets/crm-next/assets/inter-400.woff2')));
  writeFileSync(manifest, JSON.stringify({ projectSlug: 'atelier-erp', status: 'provided', light, dark,
    logo: 'logo.svg', fontFamily: 'Atelier Sans', fontFile: 'font.woff2', guidance: ['Leave clear space.'] }));
  const args = ['scripts/apply-kit.mjs', '--values', 'tests/starter/values.json', '--target', project, '--brand', manifest];
  run(...args, '--dry-run');
  assert.equal(existsSync(project), false);
  run(...args);
  run(join(project, 'scripts/crm-next.mjs'), 'check', '--target', project);
  const bundle = join(project, 'assets/crm-next');
  const css = read(join(bundle, 'app.css'));
  assert.ok(css.includes(light.accent) && css.includes(dark.accent) && css.includes('data:image/svg+xml;base64,'));
  assert.ok(css.includes('Atelier Sans') && !css.includes(home));
  assert.deepEqual(readdirSync(join(bundle, 'identity')), [css.match(/identity\/(font-\w+\.woff2)/)[1]]);
  assert.ok(read(join(project, 'docs/VISUAL-IDENTITY.md')).includes('Leave clear space.'));
  assert.ok(!existsSync(join(project, 'brand.json')));
  // The sign-in card shows the approved logo (app.css) instead of the name's letter.
  assert.ok(read(join(project, 'includes/App/Shell.php')).includes("private const MARK_STYLESHEET = 'app.css';"));
});

test('neutral, pending and partial identities work without a complete guide', t => {
  const { manifest } = sandbox(t).interview('atelier');
  for (const status of ['none', 'pending', 'partial']) {
    const partial = status === 'partial';
    writeFileSync(manifest, JSON.stringify({ projectSlug: 'atelier', status, light: partial ? light : {} }));
    const shell = "private const MARK_STYLESHEET = '';";
    const plan = [{ target: 'assets/crm-next/app.css', buffer: Buffer.from('neutral') },
      { target: 'docs/VISUAL-IDENTITY.md', buffer: Buffer.alloc(0) },
      { target: 'includes/App/Shell.php', buffer: Buffer.from(shell) }];
    applyBrand(plan, manifest, 'atelier');
    assert.equal(plan[0].buffer.toString().includes(light.accent), partial);
    assert.ok(plan[1].buffer.toString().includes(status));
    // Without a logo the sign-in card keeps the name's letter, colours or not.
    assert.equal(plan[2].buffer.toString(), shell);
  }
});

test('rejects missing decisions, mismatched clients, unsafe assets and illegible buttons before writing', t => {
  const { home, invoke, interview } = sandbox(t);
  const { manifest } = interview('atelier-erp');
  writeFileSync(join(dirname(manifest), 'bad.svg'), '<svg><script>alert(1)</script></svg>');
  const project = join(home, 'client');
  for (const [input, error] of [
    [{ status: 'unasked' }, /charte graphique/],
    [{ projectSlug: 'another' }, /slugs/],
    [{ logo: '../private.png' }, /local web asset/],
    [{ logo: 'bad.svg' }, /static/],
    [{ light: { ...light, accent: '#ffffff' } }, /contrast/],
    [{ fontFamily: '";{}' }, /font family/],
    [{ status: 'pending', light }, /partial/]
  ]) {
    writeFileSync(manifest, JSON.stringify({ projectSlug: 'atelier-erp', status: 'provided', ...input }));
    const result = invoke('scripts/apply-kit.mjs', '--values', 'tests/starter/values.json', '--target', project, '--brand', manifest);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, error);
    assert.equal(existsSync(project), false);
  }
});
