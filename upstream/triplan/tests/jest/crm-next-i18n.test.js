/**
 * CRM Next interface language (#1047): t()/tn() with French as the source language, Intl numbers and money,
 * and the dictionaries (assets/crm-next/i18n/<locale>/*.js). Each core or module dictionary must cover every
 * t()/tn() literal of its part (a module may also use core entries, always loaded with it), hold no stale entry,
 * keep placeholders and add no markup. See docs/crm-next-core.md.
 */
const fs = require('fs');
const path = require('path');

const BUNDLE = path.resolve(__dirname, '../../assets/crm-next');
const source = fs.readFileSync(path.join(BUNDLE, 'i18n.js'), 'utf8');
const manifest = JSON.parse(fs.readFileSync(path.join(BUNDLE, 'core-manifest.json'), 'utf8'));
const DICTIONARY = /^\s*(?:\/\*[\s\S]*?\*\/\s*)?CrmNextI18n\.add\('([a-z]{2})',\s*(\{[\s\S]*\})\);\s*$/;

function load(i18n, dictionaries = []) {
  delete window.CrmNextI18n;
  window.CrmNextConfig = i18n ? { i18n } : {};
  window.eval(source);
  dictionaries.forEach(([locale, entries]) => window.CrmNextI18n.add(locale, entries));
  return window.CrmNextI18n;
}

afterAll(() => { delete window.CrmNextConfig; load(null); });

describe('t() and tn()', () => {
  test('French is the source text, unchanged, with named values inserted as given', () => {
    const { t, tn, locale } = load(null, [['en', { Enregistrer: 'Save' }]]);
    expect(locale).toBe('fr');
    expect(t('Enregistrer')).toBe('Enregistrer');
    expect(t('Modifier {label} ({label})', { label: 'le <nom>' })).toBe('Modifier le <nom> (le <nom>)');
    expect(t('{absent} reste', {})).toBe('{absent} reste');
    // French plural rule: 0 and 1 are singular, as today's `n>1?'s':''`.
    expect([0, 1, 2, 1000000].map(count => tn(count, '{count} tâche', '{count} tâches'))).toEqual(['0 tâche', '1 tâche', '2 tâches', '1000000 tâches']);
  });

  test('English translates through the dictionary, falls back to French and separates contexts', () => {
    const { t, tn, locale } = load({ locale: 'en' }, [
      ['en', { Enregistrer: 'Save', '{count} tâche': '{count} task', '{count} tâches': '{count} tasks', 'statut\u0004Ouvert': 'Open', 'Modifier {label}': 'Edit {label}' }],
      ['de', { Enregistrer: 'Speichern' }],
    ]);
    expect(locale).toBe('en');
    expect(t('Enregistrer')).toBe('Save');
    expect(t('Non traduit')).toBe('Non traduit');
    expect(t('Ouvert')).toBe('Ouvert');
    expect(t('Ouvert', null, 'statut')).toBe('Open');
    expect(t('Modifier {label}', { label: 'Sara' })).toBe('Edit Sara');
    expect([0, 1, 2].map(count => tn(count, '{count} tâche', '{count} tâches'))).toEqual(['0 tasks', '1 task', '2 tasks']);
  });

  test('an unknown or malformed locale falls back to French', () => {
    expect(load({ locale: '../en' }).locale).toBe('fr');
    expect(load({ locale: 'EN' }).locale).toBe('fr');
  });
});

describe('numbers and money', () => {
  const amount = 1234567.5;
  test('French keeps today\'s fr-FR output and the « 1 234 MAD » pattern', () => {
    const { number, money } = load(null);
    expect(number(amount, { maximumFractionDigits: 2 })).toBe(amount.toLocaleString('fr-FR', { maximumFractionDigits: 2 }));
    expect(money(amount, { maximumFractionDigits: 2 })).toBe(amount.toLocaleString('fr-FR', { maximumFractionDigits: 2 }) + ' MAD');
  });

  test('English uses en-GB and the configured currency and pattern', () => {
    const { number, money, intl } = load({ locale: 'en', currency: 'EUR', intl: { en: 'en-GB' }, money: { en: '{currency} {amount}' } });
    expect(intl).toBe('en-GB');
    expect(number(amount, { maximumFractionDigits: 2 })).toBe('1,234,567.5');
    expect(money(amount, { minimumFractionDigits: 2 })).toBe('EUR 1,234,567.50');
    expect(money(12, undefined, 'MAD')).toBe('MAD 12');
  });
});

describe('dictionaries', () => {
  const owners = new Map(manifest.core.map(name => [name, 'core']));
  Object.entries(manifest.modules).forEach(([module, spec]) => spec.files.forEach(name => owners.set(name, module)));
  const ownerOf = rel => owners.get(rel) || [...owners].find(([name]) => name.endsWith('/') && rel.startsWith(name))?.[1] || 'triplan';
  const files = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? (['assets', 'i18n'].includes(entry.name) && dir === BUNDLE ? [] : files(full)) : [full];
  });
  const scripts = files(BUNDLE).filter(file => file.endsWith('.js')).map(file => path.relative(BUNDLE, file).split(path.sep).join('/'));
  const dictionaryFiles = fs.readdirSync(path.join(BUNDLE, 'i18n')).flatMap(locale => fs.readdirSync(path.join(BUNDLE, 'i18n', locale)).map(name => `i18n/${locale}/${name}`));
  const literal = raw => window.eval(raw);
  const STRING = String.raw`('(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*")`;
  const T_CALL = new RegExp(String.raw`\bt\(\s*` + STRING + String.raw`(?:\s*,\s*(?:null|undefined|\{[^{}]*\})\s*,\s*` + STRING + String.raw`)?`, 'g');
  const TN_CALL = new RegExp(String.raw`\btn\([^,()]+,\s*` + STRING + String.raw`\s*,\s*` + STRING, 'g');
  const PHP_T_CALL = new RegExp(String.raw`CrmNextLocale::t\(\s*` + STRING, 'g');
  const PHP = path.resolve(__dirname, '../../includes/CrmNext');
  const phpManifest = JSON.parse(fs.readFileSync(path.join(PHP, 'manifest.json'), 'utf8'));
  const phpTree = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => entry.isDirectory() ? phpTree(path.join(dir, entry.name)) : entry.name.endsWith('.php') ? [path.join(dir, entry.name)] : []);
  const phpFiles = part => {
    const folder = part === 'core' ? phpManifest.core : phpManifest.modules[part]?.folder;
    return folder && fs.existsSync(path.join(PHP, folder)) ? phpTree(path.join(PHP, folder)) : [];
  };

  // The core shell's static texts (shell.html, #1094), as CrmNextLocale::shell() and the preview translate them.
  // An application's shell page adds its own parts to it (Triplan's index.html: crm-next-triplan.test.js).
  const USER_NAME = '<!--TRIPLAN_NEXT_USER_NAME-->';
  function shellTexts() {
    const html = fs.readFileSync(path.join(BUNDLE, 'shell.html'), 'utf8').replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/g, '');
    const texts = new Set();
    for (const match of html.matchAll(/\b(?:aria-label|title|placeholder|alt)="([^"]+)"/g)) texts.add(match[1].split(USER_NAME).join('{name}'));
    for (const match of html.matchAll(/>[ \t\r\n]*([^<>]*?[^<> \t\r\n])[ \t\r\n]*</g)) texts.add(match[1]);
    return [...texts].filter(text => /[A-Za-zÀ-ÿ]/.test(text.replace(/&#?\w+;/g, '')) && !text.includes('<!--'));
  }

  // The page titles and the default menu's groups (#1302): the preview reads them from this file and translates them
  // at run time, a module's with its own dictionary or the core's, the home page's and the groups' with the core's.
  const preview = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../scripts/crm-next-preview-pages.json'), 'utf8'));
  const inBundle = module => manifest.modules[module].files.some(name => fs.existsSync(path.join(BUNDLE, name)));
  function titles(part) {
    if (part === 'core') return [preview.home[0], ...preview.groups.map(group => group.title)];
    const { pages = [], hidden = [] } = inBundle(part) && preview.modules[part] || {};
    return [...pages, ...hidden].map(([title]) => title);
  }

  function used(part) {
    const keys = new Set(titles(part)), texts = [];
    // Only files that take t()/tn() from CrmNextI18n; minified libraries have their own t().
    scripts.filter(rel => ownerOf(rel) === part && rel !== 'i18n.js').forEach(rel => {
      const text = fs.readFileSync(path.join(BUNDLE, rel), 'utf8');
      if (!text.includes('CrmNextI18n')) return;
      texts.push(text);
      for (const match of text.matchAll(T_CALL)) keys.add(match[2] ? literal(match[2]) + '\u0004' + literal(match[1]) : literal(match[1]));
      for (const match of text.matchAll(TN_CALL)) { keys.add(literal(match[1])); keys.add(literal(match[2])); }
    });
    // The part's PHP (includes/CrmNext, same module names): its CrmNextLocale::t() literals need an entry, and a
    // server label it translates at run time (a built-in list or default name) counts as used.
    phpFiles(part).forEach(file => {
      const text = fs.readFileSync(file, 'utf8');
      texts.push(text);
      for (const match of text.matchAll(PHP_T_CALL)) keys.add(literal(match[1]));
    });
    return { keys, texts };
  }

  const dictionary = (locale, part) => Object.assign({}, ...dictionaryFiles.filter(rel => rel.split('/')[1] === locale && ownerOf(rel) === part)
    .map(rel => JSON.parse(fs.readFileSync(path.join(BUNDLE, rel), 'utf8').match(DICTIONARY)[2])));

  test('each dictionary is strict JSON for its folder\'s locale and belongs to a core part', () => {
    expect(dictionaryFiles.length).toBeGreaterThan(0);
    dictionaryFiles.forEach(rel => {
      const match = fs.readFileSync(path.join(BUNDLE, rel), 'utf8').match(DICTIONARY);
      expect([rel, match?.[1]]).toEqual([rel, rel.split('/')[1]]);
      expect(() => JSON.parse(match[2])).not.toThrow();
      expect([rel, ownerOf(rel)]).not.toEqual([rel, 'triplan']);
    });
  });

  test('every t()/tn() literal of a part is translated in that part\'s dictionary, with no stale entry', () => {
    const locales = [...new Set(dictionaryFiles.map(rel => rel.split('/')[1]))];
    const parts = ['core', ...Object.keys(manifest.modules)];
    const problems = [], shell = shellTexts();
    locales.forEach(locale => parts.forEach(part => {
      const { keys, texts } = used(part);
      const entries = dictionary(locale, part), core = part === 'core' ? {} : dictionary(locale, 'core');
      keys.forEach(key => { if (!Object.hasOwn(entries, key) && !Object.hasOwn(core, key)) problems.push(`${locale}/${part}: missing ${JSON.stringify(key)}`); });
      // An entry no t() literal uses must still appear as a literal (a default translated at run time).
      Object.keys(entries).forEach(key => {
        const text = key.split('\u0004').pop();
        if (!keys.has(key) && !(part === 'core' && shell.includes(text)) && !texts.some(content => content.includes(`'${text}'`) || content.includes(`"${text}"`))) problems.push(`${locale}/${part}: stale ${JSON.stringify(key)}`);
      });
    }));
    expect(problems).toEqual([]);
  });

  test('every page title and every group of the default menu is translated', () => {
    expect(Object.keys(preview.modules).filter(module => !manifest.modules[module])).toEqual([]);
    expect(titles('core')).toEqual(expect.arrayContaining(['Accueil', 'Tableaux de bord', 'Relations', 'Organisation', 'Configuration']));
    const problems = [...new Set(dictionaryFiles.map(rel => rel.split('/')[1]))].flatMap(locale => ['core', ...Object.keys(manifest.modules)].flatMap(part => {
      const entries = { ...dictionary(locale, 'core'), ...dictionary(locale, part) };
      return titles(part).filter(title => !Object.hasOwn(entries, title)).map(title => `${locale}/${part}: missing title ${JSON.stringify(title)}`);
    }));
    expect(problems).toEqual([]);
  });

  test('every static text of the core shell is translated in the core dictionary', () => {
    const locales = [...new Set(dictionaryFiles.map(rel => rel.split('/')[1]))];
    const texts = shellTexts();
    expect(texts).toEqual(expect.arrayContaining(['Enregistrer', 'Navigation principale', 'Compte {name}']));
    const problems = locales.flatMap(locale => {
      const entries = dictionary(locale, 'core');
      return texts.filter(text => !Object.hasOwn(entries, text)).map(text => `${locale}/core: missing shell text ${JSON.stringify(text)}`);
    });
    expect(problems).toEqual([]);
  });

  test('translations keep their placeholders and add no markup characters', () => {
    const problems = [];
    dictionaryFiles.forEach(rel => {
      const entries = JSON.parse(fs.readFileSync(path.join(BUNDLE, rel), 'utf8').match(DICTIONARY)[2]);
      Object.entries(entries).forEach(([french, translated]) => {
        const marks = text => (text.match(/\{\w+\}/g) || []).sort().join();
        if (typeof translated !== 'string' || !translated.trim()) problems.push(`${rel}: empty ${french}`);
        else if (marks(french) !== marks(translated)) problems.push(`${rel}: placeholders ${french}`);
        else if ([...'<>&"'].some(char => translated.split(char).length > french.split(char).length)) problems.push(`${rel}: markup ${french}`);
      });
    });
    expect(problems).toEqual([]);
  });

  test('a text in several dictionaries of a locale reads the same in each (they all load together)', () => {
    const seen = new Map(), problems = [];
    dictionaryFiles.forEach(rel => {
      const locale = rel.split('/')[1];
      Object.entries(JSON.parse(fs.readFileSync(path.join(BUNDLE, rel), 'utf8').match(DICTIONARY)[2])).forEach(([french, translated]) => {
        const key = locale + '\u0000' + french, first = seen.get(key);
        if (!first) seen.set(key, { rel, translated });
        else if (first.translated !== translated) problems.push(`${french}: ${first.rel} « ${first.translated} », ${rel} « ${translated} »`);
      });
    });
    expect(problems).toEqual([]);
  });
});
