#!/usr/bin/env node
// CRM Next PHP core boundary (#1048). Checks includes/CrmNext/ (the PHP core and generic modules that ERP
// Next copies byte for byte) and the class references of the whole plugin. No PHP needed.
// Usage: node scripts/check-crm-next-php.js [--root DIR] [--scan a,b] [--prefixes A\,B\] [--baseline FILE] [--protocol FILE]
//   (exit 1 and one line per problem). Another CRM Next application (#1096) passes --root, its scanned files and
//   folders and its class prefixes; the class baseline and the protocol document are optional there.
// Rules: docs/crm-next-core.md (PHP core); identifiers: docs/crm-next-protocol.md. Jest runs the same checks.
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const CORE_DIR = 'includes/CrmNext';
// Triplan's values; an application replaces any of them with an option (paths relative to root).
const DEFAULTS = {
  root: ROOT,
  scan: ['triplan-crm.php', 'includes', 'admin', 'public', 'config'],
  prefixes: ['TriplanCRM\\', 'Models\\', 'CrmNext\\'],
  baseline: 'tests/jest/fixtures/crm-next-php-class-baseline.json',
  protocol: 'docs/crm-next-protocol.md',
};
const SKIPPED = new Set(['vendor', 'node_modules', '.git', '.claude']);
const KEYWORDS = new Set(['self', 'static', 'parent', 'class', 'array', 'callable', 'bool', 'int', 'float', 'string', 'iterable', 'object', 'mixed', 'void', 'null', 'never', 'false', 'true', 'fn', 'function', 'new', 'namespace', 'return', 'print', 'echo', 'list', 'isset', 'empty', 'unset', 'exit', 'die', 'eval', 'include', 'require', 'clone']);

const read = (rel, root = ROOT) => fs.readFileSync(path.resolve(root, rel), 'utf8');
const exists = (rel, root = ROOT) => Boolean(rel) && fs.existsSync(path.resolve(root, rel));

function phpFiles(rel, out = [], root = ROOT) {
  const full = path.join(root, rel);
  if (!fs.existsSync(full)) return out;
  if (fs.statSync(full).isFile()) { if (rel.endsWith('.php')) out.push(rel); return out; }
  for (const name of fs.readdirSync(full)) if (!SKIPPED.has(name)) phpFiles(rel + '/' + name, out, root);
  return out;
}

// Code without comments, strings or inline HTML (newlines kept for line numbers), plus the string literals.
function tokenize(text) {
  let code = '', i = 0, line = 1, php = false;
  const strings = [];
  const keep = chunk => { code += chunk.replace(/[^\n]/g, ' '); line += (chunk.match(/\n/g) || []).length; };
  while (i < text.length) {
    if (!php) {
      const open = text.indexOf('<?', i);
      const end = open < 0 ? text.length : open;
      keep(text.slice(i, end));
      if (open < 0) break;
      const tag = text.startsWith('<?php', open) ? 5 : text.startsWith('<?=', open) ? 3 : 2;
      keep(text.slice(open, open + tag)); i = open + tag; php = true; continue;
    }
    const c = text[i], two = text.slice(i, i + 2);
    if (two === '?>') { keep(two); i += 2; php = false; continue; }
    if (two === '//' || (c === '#' && text[i + 1] !== '[')) {
      let end = i; while (end < text.length && text[end] !== '\n' && text.slice(end, end + 2) !== '?>') end++;
      keep(text.slice(i, end)); i = end; continue;
    }
    if (two === '/*') { const end = text.indexOf('*/', i + 2); const stop = end < 0 ? text.length : end + 2; keep(text.slice(i, stop)); i = stop; continue; }
    if (c === "'" || c === '"') {
      let end = i + 1; while (end < text.length && text[end] !== c) end += text[end] === '\\' ? 2 : 1;
      strings.push({value: text.slice(i + 1, end), line, quote: c});
      code += c; keep(text.slice(i + 1, end)); code += c; i = end + 1; continue;
    }
    if (text.startsWith('<<<', i)) {
      const head = /^<<<[ \t]*(['"]?)([A-Za-z_]\w*)\1\r?\n/.exec(text.slice(i));
      if (head) {
        const close = new RegExp('\\n[ \\t]*' + head[2] + '\\b').exec(text.slice(i + head[0].length));
        const bodyEnd = close ? i + head[0].length + close.index : text.length;
        strings.push({value: text.slice(i + head[0].length, bodyEnd), line: line + 1, quote: head[1] === "'" ? "'" : '"'});
        const stop = close ? bodyEnd + close[0].length : text.length;
        code += "''"; keep(text.slice(i + 2, stop)); i = stop; continue;
      }
    }
    code += c; if (c === '\n') line++; i++;
  }
  return {code, strings};
}

const lineAt = (code, index) => code.slice(0, index).split('\n').length;

const escapeRegExp = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Namespace sections with their imports; references resolved the way PHP resolves class names.
// A string holding only a class name counts as a reference when the name starts with one of `prefixes`.
function analyse(text, prefixes = DEFAULTS.prefixes) {
  const named = new RegExp('^(?:' + prefixes.map(escapeRegExp).join('|') + ')');
  const {code, strings} = tokenize(text);
  const sections = [];
  const nsPattern = /\bnamespace\s+([A-Za-z_][\w\\]*)?\s*[;{]/g;
  let match, starts = [];
  while ((match = nsPattern.exec(code))) starts.push({index: match.index, name: match[1] || ''});
  if (!starts.length || starts[0].index > 0) starts.unshift({index: 0, name: '', implicit: true});
  starts.forEach((start, n) => sections.push({name: start.name, from: start.index, to: n + 1 < starts.length ? starts[n + 1].index : code.length}));
  const declared = [], references = [], functions = [], constants = [];
  for (const section of sections) {
    const body = code.slice(section.from, section.to);
    const imports = new Map();
    // Imports sit before the first class-like body; trait uses inside a class are not imports.
    const firstBody = body.search(/\b(?:class|interface|trait|enum)\s+[A-Za-z_]\w*[^{;]*\{/);
    const head = firstBody < 0 ? body : body.slice(0, firstBody);
    for (const use of head.matchAll(/(?:^|(?<=[;{}]))\s*use\s+(function\s+|const\s+)?([^;]+);/g)) {
      if (use[1]) continue;
      const clause = use[2].replace(/\s+/g, ' ').trim();
      const group = /^([\w\\]+)\\\{(.+)\}$/.exec(clause);
      const parts = group ? group[2].split(',').map(part => group[1] + '\\' + part.trim()) : clause.split(',').map(part => part.trim());
      for (const part of parts) {
        const [full, alias] = part.split(/\s+as\s+/i);
        const name = full.replace(/^\\/, '');
        imports.set((alias || name.split('\\').pop()).toLowerCase(), name);
      }
    }
    const resolve = raw => {
      if (raw.startsWith('\\')) return raw.slice(1);
      if (raw.toLowerCase().startsWith('namespace\\')) return (section.name ? section.name + '\\' : '') + raw.slice(10);
      const [first, ...rest] = raw.split('\\');
      const imported = imports.get(first.toLowerCase());
      if (imported) return [imported, ...rest].join('\\');
      return section.name ? section.name + '\\' + raw : raw;
    };
    const add = (raw, index) => {
      const name = raw.trim();
      if (!name || KEYWORDS.has(name.toLowerCase()) || /^\$/.test(name)) return;
      references.push({name: resolve(name), raw: name, line: lineAt(code, section.from + index)});
    };
    const NAME = '(\\\\?[A-Za-z_][\\w\\\\]*)';
    const patterns = [
      new RegExp('\\bnew\\s+' + NAME, 'g'),
      new RegExp('(?<![\\w\\\\$>:])' + NAME + '\\s*::', 'g'),
      new RegExp('\\binstanceof\\s+' + NAME, 'g'),
      new RegExp('\\bextends\\s+' + NAME, 'g'),
      new RegExp('(?:[(,]|\\?)\\s*' + NAME + '\\s+&?\\.{0,3}\\$', 'g'),
      new RegExp('\\b(?:function|fn)\\s*&?\\s*\\w*\\s*\\([^()]*(?:\\([^()]*\\)[^()]*)*\\)\\s*(?:use\\s*\\([^()]*\\)\\s*)?:\\s*\\??\\s*' + NAME, 'g'),
    ];
    for (const pattern of patterns) for (const m of body.matchAll(pattern)) {
      if (pattern.source.startsWith('\\bnew') && /^class\b/i.test(m[1])) continue;
      add(m[1], m.index);
    }
    for (const m of body.matchAll(/\bimplements\s+([\w\\\s,]+?)\s*\{/g)) for (const part of m[1].split(',')) add(part, m.index);
    for (const m of body.matchAll(/\bcatch\s*\(([^)$]*)/g)) for (const part of m[1].split('|')) add(part, m.index);
    for (const m of body.matchAll(/(?<![\w\\$>:])(?:abstract\s+|final\s+|readonly\s+)*(?:class|interface|trait|enum)\s+([A-Za-z_]\w*)/g)) {
      if (/(?:->|::)\s*$/.test(body.slice(Math.max(0, m.index - 3), m.index))) continue;
      declared.push((section.name ? section.name + '\\' : '') + m[1]);
    }
    for (const m of body.matchAll(/\bclass_alias\s*\(\s*([^,]+),\s*([^,)]+)/g)) {
      const alias = /^(\\?[\w\\]+)::class$/.exec(m[2].trim());
      if (alias) declared.push(resolve(alias[1]));
    }
    for (const m of body.matchAll(/(?<![\w\\$>:])\\?(triplan_[a-z0-9_]+)\s*\(/gi)) functions.push({name: m[1], line: lineAt(code, section.from + m.index)});
    for (const m of body.matchAll(/(?<![\w\\$>:'"])\\?(TRIPLAN_[A-Z0-9_]+)\b(?!\s*\()/g)) constants.push({name: m[1], line: lineAt(code, section.from + m.index)});
  }
  for (const s of strings) for (const m of s.value.matchAll(/\\?([A-Za-z_]\w*(?:\\\\?[A-Za-z_]\w*)+)/g)) {
    if (s.value.trim() === m[0] && named.test(m[1].replace(/\\\\/g, '\\'))) references.push({name: m[1].replace(/\\\\/g, '\\'), raw: s.value, line: s.line, string: true});
  }
  for (const m of text.matchAll(/class_alias\s*\(\s*[^,]+,\s*['"]\\?([\w\\]+)['"]/g)) declared.push(m[1].replace(/\\\\/g, '\\'));
  return {code, strings, declared, references, functions, constants, namespaces: sections.map(s => s.name)};
}

function loadManifest(root = ROOT) {
  return JSON.parse(read(CORE_DIR + '/manifest.json', root));
}

function contractIdentifiers(text = read(DEFAULTS.protocol)) {
  const start = text.indexOf('## Fixed identifiers');
  const section = start < 0 ? '' : text.slice(start, (text.indexOf('\n## ', start + 5) + 1 || text.length + 1) - 1);
  // Only the list items name identifiers; the section's prose quotes notation such as `{…}`.
  const items = section.split('\n').filter(line => /^\s*- |^\s{2,}\S/.test(line)).join('\n');
  return [...items.matchAll(/`([^`\s]+)`/g)].map(m => m[1]);
}

// A literal passes when the contract lists it, or, for a prefix ending in _ - : or /, an identifier starting with it.
function identifierListed(value, identifiers) {
  const literal = value.replace(/^(?:wp_ajax_nopriv_|wp_ajax_|admin_post_)/, '').replace(/\{?\$[^}]*\}?.*$/s, '');
  if (!literal) return true;
  const prefix = /[_\-:/.]$/.test(literal) || literal !== value.replace(/^(?:wp_ajax_nopriv_|wp_ajax_|admin_post_)/, '');
  return identifiers.some(id => {
    if (id === literal || id === value) return true;
    if (prefix) return id.startsWith(literal);
    return id.includes('{') && new RegExp('^' + id.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\\?\{[^}]*\\?\}/g, '.+') + '$').test(literal);
  });
}

function part(rel, manifest) {
  const inside = rel.slice(CORE_DIR.length + 1);
  if (inside.startsWith(manifest.core)) return 'core';
  for (const [module, spec] of Object.entries(manifest.modules)) if (inside.startsWith(spec.folder)) return module;
  return null;
}

function namespaceFor(rel) {
  return 'CrmNext\\' + path.posix.dirname(rel.slice(CORE_DIR.length + 1)).split('/').join('\\');
}

// Parts whose PHP files are in the tree: an application copies the core and only the modules it chose (#1096).
function presentParts(sources, manifest) {
  const parts = new Set(['core']);
  for (const rel of sources.keys()) if (rel.startsWith(CORE_DIR + '/') && rel.endsWith('.php')) { const owner = part(rel, manifest); if (owner) parts.add(owner); }
  return parts;
}

// Core: only CrmNext\Core. Module: core, itself and its declared modules. Nothing from Triplan.
// Without a protocol document (`identifiers` null) the fixed-identifier rule is skipped.
function coreProblems(sources, manifest, identifiers, frontModules) {
  const problems = [];
  const folders = {core: 'CrmNext\\' + manifest.core.replace(/\/$/, '').split('/').join('\\') + '\\'};
  for (const [module, spec] of Object.entries(manifest.modules)) {
    folders[module] = 'CrmNext\\' + spec.folder.replace(/\/$/, '').split('/').join('\\') + '\\';
    if (frontModules && !frontModules.includes(module)) problems.push(`${CORE_DIR}/manifest.json: module ${module} is not in assets/crm-next/core-manifest.json`);
    for (const used of spec.uses || []) if (!manifest.modules[used]) problems.push(`${CORE_DIR}/manifest.json: module ${module} uses unknown module ${used}`);
  }
  const pattern = new RegExp(manifest.vocabulary.pattern, 'gi');
  for (const [rel, text] of sources) {
    if (!rel.startsWith(CORE_DIR + '/') || !rel.endsWith('.php')) continue;
    const owner = part(rel, manifest);
    if (!owner) { problems.push(`${rel}: outside the core and module folders of ${CORE_DIR}/manifest.json`); continue; }
    const info = analyse(text);
    const expected = namespaceFor(rel);
    if (!info.namespaces.includes(expected) || info.namespaces.some(name => name && name !== expected)) problems.push(`${rel}: namespace must be ${expected}`);
    const allowed = [folders.core, ...(owner === 'core' ? [] : [folders[owner], ...(manifest.modules[owner].uses || []).map(used => folders[used])])];
    for (const ref of info.references) {
      if (/^(TriplanCRM|Models)\\/.test(ref.name)) problems.push(`${rel}:${ref.line}: ${owner} file references Triplan class ${ref.name}`);
      else if (ref.name.startsWith('CrmNext\\') && !allowed.some(prefix => ref.name.startsWith(prefix))) problems.push(`${rel}:${ref.line}: ${owner} file references ${ref.name}, outside ${owner === 'core' ? 'the core' : 'the core, ' + owner + ' and its declared modules'}`);
    }
    for (const fn of info.functions) problems.push(`${rel}:${fn.line}: ${owner} file calls Triplan function ${fn.name}()`);
    for (const constant of info.constants) problems.push(`${rel}:${constant.line}: ${owner} file reads Triplan constant ${constant.name}`);
    for (const s of identifiers ? info.strings : []) {
      for (const m of s.value.matchAll(/(?:^|[^A-Za-z0-9])((?:_?triplan|_?tp_)[A-Za-z0-9_\-:./{}$]*)/gi)) {
        const literal = s.value.slice(s.value.indexOf(m[1]));
        const candidate = /^[\w\-:./{}$]+$/.test(s.value) ? s.value : m[1];
        if (!identifierListed(candidate, identifiers) && !identifierListed(literal, identifiers)) problems.push(`${rel}:${s.line}: identifier '${candidate}' is not in the fixed identifiers of docs/crm-next-protocol.md`);
      }
    }
    const count = (text.match(pattern) || []).length;
    const recorded = manifest.vocabulary.counts[rel.slice(CORE_DIR.length + 1)] ?? 0;
    if (count > recorded) problems.push(`${rel}: ${count} Triplan words, the ratchet allows ${recorded}. Move the Triplan part to a Triplan registration (docs/crm-next-core.md).`);
  }
  return problems;
}

// Every TriplanCRM\, Models\ or CrmNext\ class (an application's own prefixes) the plugin names must be declared
// somewhere (or aliased).
function classProblems(sources, baseline = [], {prefixes = DEFAULTS.prefixes, baselineFile = DEFAULTS.baseline} = {}) {
  const ours = name => prefixes.some(prefix => name.startsWith(prefix));
  const declared = new Set();
  const analysed = new Map();
  for (const [rel, text] of sources) { const info = analyse(text, prefixes); analysed.set(rel, info); info.declared.forEach(name => declared.add(name.toLowerCase())); }
  const problems = [], seen = new Set();
  for (const [rel, info] of analysed) {
    for (const ref of info.references) {
      if (!ours(ref.name) || declared.has(ref.name.toLowerCase())) continue;
      const key = `${rel}: ${ref.name}`;
      seen.add(key);
      if (!baseline.includes(key)) problems.push(`${rel}:${ref.line}: unknown class ${ref.name}${ref.raw !== ref.name ? ` (written ${ref.raw})` : ''}`);
    }
  }
  for (const key of baseline) if (!seen.has(key)) problems.push(`${baselineFile}: '${key}' is resolved now; remove it from the baseline.`);
  return problems;
}

function currentSources(root = ROOT, scan = DEFAULTS.scan) {
  const files = [...new Set(scan.flatMap(rel => phpFiles(rel, [], root)))];
  return new Map(files.map(rel => [rel, read(rel, root)]));
}

// options: root, scan, prefixes, baseline and protocol; see DEFAULTS. A missing baseline or protocol file is
// allowed: no baseline, and no fixed-identifier rule (with a note).
function run(options = {}) {
  const {root, scan, prefixes, baseline: baselineFile, protocol} = {...DEFAULTS, ...options};
  const sources = currentSources(root, scan);
  const manifest = loadManifest(root);
  const frontFile = 'assets/crm-next/core-manifest.json';
  const front = exists(frontFile, root) ? JSON.parse(read(frontFile, root)) : null;
  const baseline = exists(baselineFile, root) ? JSON.parse(read(baselineFile, root)).unresolved : [];
  const identifiers = exists(protocol, root) ? contractIdentifiers(read(protocol, root)) : null;
  const notes = identifiers ? [] : [`No ${protocol || 'protocol document'}: the fixed-identifier rule was skipped.`];
  const problems = [...coreProblems(sources, manifest, identifiers, front && Object.keys(front.modules)), ...classProblems(sources, baseline, {prefixes, baselineFile})];
  const pattern = new RegExp(manifest.vocabulary.pattern, 'gi');
  const present = presentParts(sources, manifest);
  for (const module of present) for (const used of module === 'core' ? [] : manifest.modules[module].uses || []) {
    if (manifest.modules[used] && !present.has(used)) problems.push(`${CORE_DIR}/manifest.json: module ${module} uses ${used}, which is not in this tree`);
  }
  // Files outside includes/CrmNext/ a module reads (an application copies them with it).
  for (const module of present) for (const file of module === 'core' ? [] : manifest.modules[module].files || []) {
    if (!exists(file, root)) problems.push(`${CORE_DIR}/manifest.json: module ${module} needs ${file}, which is not in this tree`);
  }
  for (const [file, recorded] of Object.entries(manifest.vocabulary.counts)) {
    const rel = CORE_DIR + '/' + file;
    if (!sources.has(rel)) {
      // A module the application left out takes its ratchet entries with it.
      if (present.has(part(rel, manifest))) problems.push(`${CORE_DIR}/manifest.json: ratchet entry for a missing file ${file}`);
      continue;
    }
    const count = (sources.get(rel).match(pattern) || []).length;
    if (count < recorded) notes.push(`PHP core ratchet: ${file} now has ${count} Triplan words; lower its count in ${CORE_DIR}/manifest.json to ${count}.`);
  }
  return {problems, notes};
}

function parseArguments(argv) {
  const options = {};
  for (let i = 0; i < argv.length; i++) {
    const [flag, inline] = argv[i].split(/=(.*)/s);
    const value = inline !== undefined ? inline : argv[++i];
    if (value === undefined) throw new Error(`${flag} needs a value`);
    if (flag === '--root') options.root = path.resolve(value);
    else if (flag === '--baseline') options.baseline = value;
    else if (flag === '--protocol') options.protocol = value;
    else if (flag === '--scan') options.scan = value.split(',').filter(Boolean);
    else if (flag === '--prefixes') options.prefixes = value.split(',').filter(Boolean);
    else throw new Error(`Unknown option ${flag}`);
  }
  return options;
}

module.exports = {tokenize, analyse, coreProblems, classProblems, contractIdentifiers, identifierListed, currentSources, loadManifest, presentParts, parseArguments, run, CORE_DIR, DEFAULTS};

if (require.main === module) {
  let options;
  try { options = parseArguments(process.argv.slice(2)); } catch (error) { console.error(error.message); process.exit(2); }
  const {problems, notes} = run(options);
  notes.forEach(note => console.log(note));
  problems.forEach(problem => console.error(problem));
  if (problems.length) process.exit(1);
  console.log('CRM Next PHP core: OK');
}
