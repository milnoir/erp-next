#!/usr/bin/env node
/* Static checks with no dependencies. Run before committing: npm run check
   To check a copy inside another project: node scripts/check.mjs <path-to-the-copied-folder>
   1. Every local file referenced by index.html and the CSS exists.
   2. Every locale defines the same keys as English, and every t('key') used in the code exists.
   3. No runtime file loads code or fonts from a third-party host.
   4. Every JavaScript file parses. */
import { readFile, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const root = resolve(process.argv[2] || fileURLToPath(new URL('..', import.meta.url)));
const errors = [];
const read = (file) => readFile(join(root, file), 'utf8');

async function walk(dir, extensions) {
  const out = [];
  for (const entry of await readdir(join(root, dir), { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...await walk(path, extensions));
    else if (extensions.some((ext) => entry.name.endsWith(ext))) out.push(path);
  }
  return out;
}

// 1. References
const html = await read('index.html');
for (const [, ref] of html.matchAll(/(?:src|href)="([^"#:]+)"/g)) {
  if (!existsSync(join(root, ref))) errors.push(`index.html references a missing file: ${ref}`);
}
const styles = [...await walk('src', ['.css']), ...await walk('assets', ['.css'])];
for (const file of styles) {
  const css = await read(file);
  for (const [, ref] of css.matchAll(/url\(['"]?([^'")]+)['"]?\)/g)) {
    if (/^(data:|https?:|#)/.test(ref) || ref.endsWith('.ttf')) continue;
    if (!existsSync(join(root, dirname(file), ref))) errors.push(`${file} references a missing file: ${ref}`);
  }
}

// 2. Locales
const context = { window: {}, document: { documentElement: {} } };
vm.runInNewContext(`${await read('src/core/i18n.js')}`, context);
const { messages } = context.window.Crm.i18n;
const english = Object.keys(messages.en);
for (const [locale, entries] of Object.entries(messages)) {
  for (const key of english) if (!(key in entries)) errors.push(`Locale "${locale}" is missing "${key}"`);
  for (const key of Object.keys(entries)) if (!english.includes(key)) errors.push(`Locale "${locale}" has an unknown key "${key}"`);
}
const scripts = [...await walk('src', ['.js']), ...await walk('modules', ['.js']), 'app.config.js'];
for (const file of scripts) {
  const code = await read(file);
  for (const [, key] of code.matchAll(/\bt\(\s*'([a-zA-Z]+\.[a-zA-Z.]+)'/g)) {
    if (!english.includes(key)) errors.push(`${file} uses an unknown string key "${key}"`);
  }
  for (const [, key] of code.matchAll(/data-i18n(?:-label)?="([^"]+)"/g)) if (!english.includes(key)) errors.push(`${file} uses an unknown string key "${key}"`);
  // 3. Third-party runtime hosts
  if (/(?:src|href)=["']https?:\/\//.test(code) || /import\s*\(\s*['"]https?:/.test(code)) errors.push(`${file} loads a remote resource`);
  // 4. Syntax
  try { new vm.Script(code, { filename: file }); } catch (error) { errors.push(`${file}: ${error.message}`); }
}
for (const [, key] of html.matchAll(/data-i18n(?:-label)?="([^"]+)"/g)) if (!english.includes(key)) errors.push(`index.html uses an unknown string key "${key}"`);
if (/(?:src|href)="https?:\/\//.test(html)) errors.push('index.html loads a remote resource');

if (errors.length) {
  console.error(`✗ ${errors.length} problem(s):\n${errors.map((e) => `  - ${e}`).join('\n')}`);
  process.exit(1);
}
console.log(`✓ ${scripts.length} scripts, ${styles.length} stylesheets and ${Object.keys(messages).length} locales checked (${relative(process.cwd(), root) || '.'})`);
