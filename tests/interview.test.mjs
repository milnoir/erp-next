import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { applyBrand, contrast } from '../scripts/brand.mjs';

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
// A square 64 px PNG, and the start of PNG files of other sizes (brand.mjs reads only the signature and IHDR).
const squarePng = readFileSync(join(root, 'tests/starter/icon.png'));
const pngHeader = (width, height) => {
  const header = Buffer.alloc(33);
  Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex').copy(header);
  header.writeUInt32BE(width, 16);
  header.writeUInt32BE(height, 20);
  return header;
};
const shellConstants = "private const HAS_LOGO = false;\nprivate const TAB_ICON = '';";
// The files applyBrand changes, as the kit gives them (brand.mjs reads the starter's surface, canvas and focus colours).
const starterCss = read(join(root, 'kit/assets/crm-next/app.css'));
const starterPlan = () => [{ target: 'assets/crm-next/app.css', buffer: Buffer.from(starterCss) },
  { target: 'docs/VISUAL-IDENTITY.md', buffer: Buffer.alloc(0) },
  { target: 'includes/App/Shell.php', buffer: Buffer.from(shellConstants) }];

test('kickoff applies an approved identity and leaves private files behind', t => {
  const { home, run, interview } = sandbox(t);
  const { manifest } = interview('atelier-erp');
  const folder = dirname(manifest);
  const project = join(home, 'workspace');
  writeFileSync(join(folder, 'notes.md'), 'private');
  writeFileSync(join(folder, 'logo.svg'), '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><circle cx="4" cy="4" r="4"/></svg>');
  writeFileSync(join(folder, 'font.woff2'), readFileSync(join(root, 'upstream/triplan/assets/crm-next/assets/inter-400.woff2')));
  writeFileSync(join(folder, 'icon.png'), squarePng);
  writeFileSync(manifest, JSON.stringify({ projectSlug: 'atelier-erp', status: 'provided', light, dark,
    logo: 'logo.svg', icon: 'icon.png', fontFamily: 'Atelier Sans', fontFile: 'font.woff2', guidance: ['Leave clear space.'] }));
  const args = ['scripts/apply-kit.mjs', '--values', 'tests/starter/values.json', '--target', project, '--brand', manifest];
  run(...args, '--dry-run');
  assert.equal(existsSync(project), false);
  run(...args);
  run(join(project, 'scripts/crm-next.mjs'), 'check', '--target', project);
  const bundle = join(project, 'assets/crm-next');
  const css = read(join(bundle, 'app.css'));
  assert.ok(css.includes(light.accent) && css.includes(dark.accent) && css.includes('data:image/svg+xml;base64,'));
  // Both accents are readable on their theme's surface and canvas, so they outline the focused button or field.
  const approved = css.split('/* Approved client identity */')[1];
  assert.match(approved, /html:root \{[^}]*--focus: #205746;/);
  assert.match(approved, /html\[data-theme="dark"\]:root \{[^}]*--focus: #94D6B9;/);
  assert.ok(css.includes('Atelier Sans') && !css.includes(home));
  const shell = read(join(project, 'includes/App/Shell.php'));
  // The sign-in card shows the logo app.css draws instead of the name's letter; the tab shows the approved icon.
  assert.ok(shell.includes('private const HAS_LOGO = true;'));
  const icon = shell.match(/private const TAB_ICON = '(identity\/icon-\w+\.png)';/)[1];
  assert.deepEqual(readFileSync(join(bundle, icon)), squarePng);
  assert.deepEqual(readdirSync(join(bundle, 'identity')).sort(), [css.match(/identity\/(font-\w+\.woff2)/)[1], icon.slice(9)].sort());
  const identity = read(join(project, 'docs/VISUAL-IDENTITY.md'));
  assert.ok(identity.includes('Leave clear space.') && identity.includes('Tab icon · Its own square PNG'));
  assert.ok(!existsSync(join(project, 'brand.json')));
});

test('neutral, pending and partial identities work without a complete guide', t => {
  const { manifest } = sandbox(t).interview('atelier');
  for (const status of ['none', 'pending', 'partial']) {
    const partial = status === 'partial';
    writeFileSync(manifest, JSON.stringify({ projectSlug: 'atelier', status, light: partial ? light : {} }));
    const plan = starterPlan();
    applyBrand(plan, manifest, 'atelier');
    assert.equal(plan[0].buffer.toString().includes(light.accent), partial);
    assert.ok(plan[1].buffer.toString().includes(status));
    // Without a logo the sign-in card shows the name's letter (in the colours of app.css, the project's when it
    // has some) and the tab keeps its empty icon.
    assert.equal(plan[2].buffer.toString(), shellConstants);
  }
});

test('the tab icon is the approved icon, else a raster logo, else none', t => {
  const { manifest } = sandbox(t).interview('atelier');
  writeFileSync(join(dirname(manifest), 'mark.png'), squarePng);
  writeFileSync(join(dirname(manifest), 'mark.svg'), '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><circle cx="4" cy="4" r="4"/></svg>');
  for (const [input, icon, line] of [
    [{ icon: 'mark.png' }, /^identity\/icon-\w+\.png$/, 'Its own square PNG'],
    [{ logo: 'mark.png' }, /^identity\/logo-\w+\.png$/, 'The navigation mark'],
    // An SVG logo is only inlined in app.css, never served as a file: no icon until a PNG one is approved.
    [{ logo: 'mark.svg' }, /^$/, 'add a square PNG icon']
  ]) {
    writeFileSync(manifest, JSON.stringify({ projectSlug: 'atelier', status: 'partial', ...input }));
    const plan = starterPlan();
    applyBrand(plan, manifest, 'atelier');
    const value = plan[2].buffer.toString().match(/TAB_ICON = '([^']*)'/)[1];
    assert.match(value, icon);
    assert.equal(plan[2].buffer.toString().includes('HAS_LOGO = true;'), Boolean(input.logo));
    assert.ok(plan[1].buffer.toString().includes('Tab icon · ') && plan[1].buffer.toString().includes(line));
    // The icon is the bundle file the kickoff writes, once: a raster logo is not copied twice.
    const files = plan.filter(entry => entry.target.startsWith('assets/crm-next/identity/')).map(entry => entry.target);
    assert.deepEqual(files, value ? ['assets/crm-next/' + value] : []);
  }
});

test("the starter's focus outline is readable in both themes", () => {
  for (const block of [starterCss.match(/html:root \{([^}]*)\}/)[1], starterCss.match(/html\[data-theme="dark"\]:root \{([^}]*)\}/)[1]]) {
    const value = key => block.match(new RegExp(`--${key}: (#[0-9a-f]{6}|#[0-9a-f]{3});`, 'i'))[1].replace(/^#(.)(.)(.)$/, '#$1$1$2$2$3$3');
    for (const key of ['surface', 'canvas']) assert.ok(contrast(value('focus'), value(key)) >= 3, `--focus on --${key}`);
  }
});

test("the focus outline is the approved colour, else a readable accent, else the starter's", t => {
  const { manifest } = sandbox(t).interview('atelier');
  // A light accent with dark text: its buttons are readable (4.5:1) but its outline would not be (3:1).
  const yellow = { accent: '#E8C547', 'accent-hover': '#D9B53A', 'on-accent': '#1F2226' };
  for (const [input, focus, line] of [
    [{ status: 'none' }, {}, "Light: the starter's, Dark: the starter's"],
    [{ status: 'partial', light, dark }, { light: light.accent, dark: dark.accent }, 'Light: the accent, Dark: the accent'],
    [{ status: 'partial', light: yellow }, {}, "Light: the starter's (the accent is under 3:1), Dark: the starter's"],
    [{ status: 'partial', light: { ...yellow, focus: '#6B5300' }, dark: { ...dark, focus: '#F0F2F4' } },
      { light: '#6B5300', dark: '#F0F2F4' }, 'Light: approved colour, Dark: approved colour']
  ]) {
    writeFileSync(manifest, JSON.stringify({ projectSlug: 'atelier', ...input }));
    const plan = starterPlan();
    applyBrand(plan, manifest, 'atelier');
    const approved = plan[0].buffer.toString().slice(starterCss.length);
    const set = selector => approved.match(new RegExp(selector + ' \\{([^}]*)\\}'))?.[1].match(/--focus: (#\w+);/)?.[1];
    assert.equal(set('html:root'), focus.light);
    assert.equal(set('html\\[data-theme="dark"\\]:root'), focus.dark);
    assert.equal((approved.match(/--focus:/g) || []).length, Object.keys(focus).length);
    assert.ok(plan[1].buffer.toString().includes('- Focus outline · ' + line));
  }
});

test('rejects missing decisions, mismatched clients, unsafe assets and illegible buttons before writing', t => {
  const { home, invoke, interview } = sandbox(t);
  const { manifest } = interview('atelier-erp');
  writeFileSync(join(dirname(manifest), 'bad.svg'), '<svg><script>alert(1)</script></svg>');
  writeFileSync(join(dirname(manifest), 'wide.png'), pngHeader(64, 32));
  writeFileSync(join(dirname(manifest), 'tiny.png'), pngHeader(16, 16));
  writeFileSync(join(dirname(manifest), 'icon.jpg'), Buffer.from([255, 216, 255, 224]));
  const project = join(home, 'client');
  for (const [input, error] of [
    [{ status: 'unasked' }, /charte graphique/],
    [{ projectSlug: 'another' }, /slugs/],
    [{ logo: '../private.png' }, /local web asset/],
    [{ logo: 'bad.svg' }, /static/],
    [{ icon: 'wide.png' }, /square PNG/],
    [{ icon: 'tiny.png' }, /square PNG/],
    [{ icon: 'icon.jpg' }, /square PNG/],
    [{ light: { ...light, accent: '#ffffff' } }, /contrast/],
    [{ light: { ...light, focus: '#C9D3CF' } }, /light focus contrast/],
    // A surface the starter's light-grey dark outline cannot be seen on needs its own approved focus colour.
    [{ dark: { surface: '#E0E0E0' } }, /Approve a dark focus colour/],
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
