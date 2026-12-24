/**
 * Triplan's side of portable CRM Next suites (#1096). These tests read Triplan application files (the classic
 * CRM, app.js, the shell page, the edition editor), so they stay here while the portable suites they came from
 * (crm-next-holidays, crm-next-assets, crm-next-collection-table, crm-next-host, crm-next-i18n) run in any
 * CRM Next application.
 */
const fs = require('fs');
const path = require('path');

const read = rel => fs.readFileSync(path.resolve(__dirname, '../..', rel), 'utf8');

describe('public holidays', () => {
  const i18n = read('assets/crm-next/i18n.js');
  const fields = list => list.map(({ date, name, provisional, kind }) => ({ date, name, provisional, kind }));

  afterEach(() => {
    delete window.CrmNextHolidays; delete window.TriplanMoroccoHolidays; delete window.TriplanNextConfig;
    window.eval(i18n);
  });

  test('the Moroccan dataset gives the classic CRM dates and French names', () => {
    window.eval(read('assets/js/admin/editions/morocco-holidays.js'));
    window.TriplanNextConfig = { i18n: { holidays: ['morocco'] } };
    window.eval(i18n);
    delete window.CrmNextHolidays;
    window.eval(read('assets/crm-next/holidays.js'));
    window.eval(read('assets/crm-next/holidays/morocco.js'));
    for (let year = 2023; year <= 2029; year++) {
      expect(fields(window.CrmNextHolidays.forYear(year))).toEqual(fields(window.TriplanMoroccoHolidays.forYear(year)));
    }
  });

  // The server counts leave days with the same dataset (TriplanCRM\Hr\PublicHolidays, #1377): LeaveTest.php reads this fixture too.
  test('the calendars and the server share the same dates', () => {
    window.TriplanNextConfig = { i18n: { holidays: ['morocco'] } };
    window.eval(i18n);
    delete window.CrmNextHolidays;
    window.eval(read('assets/crm-next/holidays.js'));
    window.eval(read('assets/crm-next/holidays/morocco.js'));
    const years = JSON.parse(read('tests/fixtures/moroccan-holidays.json'));
    Object.entries(years).forEach(([year, rows]) => {
      expect(window.CrmNextHolidays.forYear(Number(year)).map(({ date, name, provisional }) => [date, name, provisional])).toEqual(rows);
    });
  });
});

describe('bundle assets', () => {
  const base = 'https://staging.triplan.ma/plugin/assets/crm-next/';

  beforeEach(() => {
    document.head.innerHTML = ''; document.body.innerHTML = '';
    window.TriplanNextConfig = { assetBase: base, assetVersion: 'abc123', ajaxUrl: '/ajax', richNonce: 'nonce' };
    window.eval(read('assets/crm-next/assets.js'));
  });
  afterEach(() => {
    jest.restoreAllMocks();
    delete window.TriplanNextAssets; delete window.TriplanEditionTableEditor; delete window.TriplanConfirm; delete window.TriplanProviderLinkControls;
    delete window.TriplanNextConfig; delete window.PrototypeEditionEditor;
  });

  test('edition editor scripts and styles use the same version', async () => {
    const urls = [], editor = { destroy: jest.fn(), isEditing: () => false, hasPending: () => false };
    document.body.innerHTML = '<main id="app"></main>';
    delete window.TriplanEditionTableEditor; delete window.TriplanConfirm; delete window.TriplanProviderLinkControls;
    jest.spyOn(document.head, 'append').mockImplementation(node => {
      urls.push(node.src);
      if (node.src.includes('vendor/edition-editor.js')) window.TriplanEditionTableEditor = jest.fn(() => editor);
      node.onload();
    });
    window.eval(read('assets/crm-next/edition-editor.js')); window.PrototypeEditionEditor.mount({ get: jest.fn() });
    await window.PrototypeEditionEditor.ensure();
    expect(urls).toHaveLength(3);
    expect(urls.every(url => new URL(url).searchParams.get('v') === 'abc123')).toBe(true);
    expect([...document.querySelectorAll('[data-edition-style]')].map(node => node.href)).toEqual([base + 'vendor/edition-editor.css?v=abc123']);
    expect(document.querySelector('link[href*="vendor/confirmations.css"]')).toBeNull();
    window.PrototypeEditionEditor.destroy();
  });
});

describe('record kinds', () => {
  // The tasks and users modules register their kinds in their entry files (#1094), on the shared workspace;
  // app.js registers Triplan's kinds at load: replay only that registration block.
  const appSource = read('assets/crm-next/app.js');
  const registration = appSource.slice(appSource.indexOf('  const crmHost=window.CrmNextHost'), appSource.indexOf('  // The shared record workspace'));

  // The helpers app.js used before the shared host (#1017), kept to prove the registry changes nothing.
  const legacy = {
    kindOf: key => String(key).startsWith('user:') ? 'user' : String(key).startsWith('role:') ? 'role' : String(key).startsWith('contact:') ? 'contact' : String(key).startsWith('edition:') ? 'edition' : String(key).startsWith('destination:') ? 'destination' : String(key).startsWith('activity:') ? 'activity' : String(key).startsWith('evaluation:') ? 'evaluation' : String(key).startsWith('provider:') ? 'provider' : String(key).startsWith('task:') ? 'task' : String(key).startsWith('task-type:') ? 'task-type' : 'lead',
    idOf: key => legacy.kindOf(key) === 'role' ? String(key).slice(5) : legacy.kindOf(key) === 'task-type' ? String(key).slice(10) : Number(String(key).replace(/^(contact|edition|destination|activity|evaluation|provider|user|task):/, '')),
    keyOf: (id, kind) => kind === 'lead' ? Number(id) : kind + ':' + (kind === 'role' || kind === 'task-type' ? String(id) : Number(id)),
    shape: kind => ({task: 'contactWorkspace', 'task-type': 'contactWorkspace', user: 'contactWorkspace', role: 'contactWorkspace', contact: 'contactWorkspace', edition: 'editionWorkspace', destination: 'destinationWorkspace', activity: 'activityWorkspace', provider: 'providerWorkspace', evaluation: 'evaluationWorkspace'})[kind] || 'workspace',
  };

  let host;
  beforeEach(() => {
    window.eval(read('assets/crm-next/host.js'));
    ['workspace-host.js', 'task-host.js', 'user-host.js'].forEach(name => window.eval(read('assets/crm-next/' + name)));
    host = new Function(registration + '\nreturn crmHost;')();
  });

  test('kind and id of every tab key match the previous helpers', () => {
    const keys = [12, '12', null, 'contact:7', 'edition:3001', 'destination:9001', 'activity:4001', 'evaluation:120001',
      'provider:8101', 'user:81001', 'role:administrator', 'role:crm_photo', 'task:9101', 'task-type:custom_call', 'unknown:4'];
    for (const key of keys) {
      expect(host.kindOf(key)).toBe(legacy.kindOf(key));
      expect(host.idOf(key)).toEqual(legacy.idOf(key));
    }
  });

  test('tab keys, record ids and loading shapes match the previous helpers', () => {
    const kinds = ['lead', 'contact', 'edition', 'destination', 'activity', 'evaluation', 'provider', 'user', 'role', 'task', 'task-type', 'unregistered'];
    for (const kind of kinds) {
      for (const id of [5, '5', 'administrator']) expect(host.keyOf(id, kind)).toEqual(legacy.keyOf(id, kind));
      expect(host.spec(kind)?.shape || 'workspace').toBe(legacy.shape(kind));
    }
    expect(host.recordId('5', 'role')).toBe('5');
    expect(host.recordId('5', 'edition')).toBe(5);
  });

  test('only users and roles are access kinds; five kinds have record-scoped rights', () => {
    const kinds = ['lead', 'contact', 'edition', 'destination', 'activity', 'evaluation', 'provider', 'user', 'role', 'task', 'task-type'];
    expect(kinds.filter(kind => host.spec(kind).access)).toEqual(['user', 'role']);
    expect(kinds.filter(kind => host.spec(kind).scoped)).toEqual(['edition', 'destination', 'activity', 'evaluation', 'provider']);
  });

  test('the default kind opens bare ids; the modules\' kinds carry their lifecycle', () => {
    expect(host.defaultKind()).toBe('lead');
    expect(host.spec('task').mount).toEqual(expect.any(Function));
    expect(host.spec('role').run).toEqual(expect.any(Function));
  });
});

describe('shell page', () => {
  afterEach(() => {
    delete window.TriplanNextConfig; delete window.currentUserPrefs;
    sessionStorage.clear();
  });

  test('the page bootstrap lets the account copy win over an older tab copy', () => {
    const html = read('assets/crm-next/index.html');
    const bootstrap = html.match(/<script>(var currentUser = String\(window\.CrmNextConfig[^<]+)<\/script>/)[1];
    window.TriplanNextConfig = { user: { id: 7 }, prefs: { nextEditionsCols: [2] } };
    sessionStorage.setItem('triplan-next-table-7', JSON.stringify({ nextEditionsCols: [1], nextEditionsColsSort: { col: 'id', dir: 'desc' } }));
    window.eval(bootstrap);
    expect(window.currentUserPrefs).toEqual({ nextEditionsCols: [2], nextEditionsColsSort: { col: 'id', dir: 'desc' } });
  });

  // The static texts of a shell page, as crm-next-i18n.test.js reads them from the core shell.
  const USER_NAME = '<!--TRIPLAN_NEXT_USER_NAME-->';
  function shellTexts(name) {
    const html = read('assets/crm-next/' + name).replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/g, '');
    const texts = new Set();
    for (const match of html.matchAll(/\b(?:aria-label|title|placeholder|alt)="([^"]+)"/g)) texts.add(match[1].split(USER_NAME).join('{name}'));
    for (const match of html.matchAll(/>[ \t\r\n]*([^<>]*?[^<> \t\r\n])[ \t\r\n]*</g)) texts.add(match[1]);
    return [...texts].filter(text => /[A-Za-zÀ-ÿ]/.test(text.replace(/&#?\w+;/g, '')) && !text.includes('<!--'));
  }

  test('Triplan\'s index.html keeps every region, action and shell text of the core shell', () => {
    const attributes = name => new Set([...read('assets/crm-next/' + name).matchAll(/\b(id|data-action|class)="([^"]+)"/g)].map(match => match[1] + '=' + match[2]));
    const index = attributes('index.html');
    expect([...attributes('shell.html')].filter(value => !index.has(value))).toEqual([]);
    // Triplan replaces the neutral heading, list and record labels with its own French ones; the rest stays.
    const triplan = new Set(shellTexts('index.html')), neutral = ['Aller au contenu', 'Contenu', 'Liste des fiches', 'Largeur de la liste des fiches', 'Fiche'];
    expect(shellTexts('shell.html').filter(text => !triplan.has(text) && !neutral.includes(text))).toEqual([]);
  });
});

describe('module shell lines (#1304)', () => {
  const manifest = JSON.parse(read('assets/crm-next/core-manifest.json'));
  const LINE = /^\s*(?:<link (?:id="\w+" )?rel="stylesheet" href="([^"]+)">|<script defer src="([^"]+)"><\/script>|(<!--\w+-->))$/;
  const lines = name => read('assets/crm-next/' + name).split('\n').map(line => line.match(LINE)?.slice(1).find(Boolean)).filter(Boolean);
  const owner = new Map([...manifest.core.map(name => [name, 'core']), ...Object.entries(manifest.modules).flatMap(([module, spec]) => spec.files.map(name => [name, module]))]);

  test('Triplan\'s index.html loads the core and module files as shell.html and the manifest place them', () => {
    const after = {};
    for (const module of manifest.shellOrder) for (const [line, files] of Object.entries(manifest.modules[module].shell)) (after[line] ||= []).push(...files);
    const composed = lines('shell.html').flatMap(line => [line, ...(after[line] || [])]);
    expect(lines('index.html').filter(line => line.startsWith('<!--') || owner.has(line))).toEqual(composed);
  });

  test('every module file has a declared place or a script that loads it on demand', () => {
    const placed = new Set(Object.values(manifest.modules).flatMap(spec => Object.values(spec.shell || {}).flat()));
    const folder = path.resolve(__dirname, '../../assets/crm-next');
    const scripts = ['', 'vendor/'].flatMap(dir => fs.readdirSync(path.join(folder, dir)).filter(name => name.endsWith('.js')).map(name => dir + name));
    const loaded = new Set(scripts.flatMap(script => [...read('assets/crm-next/' + script).matchAll(/['"`]((?:[\w.-]+\/)*[\w.-]+\.(?:js|css))['"`?]/g)].map(match => match[1]).filter(name => name !== script)));
    // Dictionaries and holiday datasets are loaded by their folder; rich-editor.js is the workshop's bridge, never loaded here.
    const other = name => /^(?:i18n|holidays)\/|\/$|^rich-editor\.js$/.test(name);
    const files = Object.values(manifest.modules).flatMap(spec => spec.files);
    expect(files.filter(name => !placed.has(name) && !loaded.has(name) && !other(name))).toEqual([]);
  });
});

describe('earlier global names (#1187)', () => {
  test('the shell loads legacy-names right after i18n.js and its dictionaries, before every other script', () => {
    const html = read('assets/crm-next/index.html');
    const scripts = [...html.matchAll(/<script defer src="([^"]+)"/g)].map(match => match[1]);
    expect(scripts.slice(0, 3)).toEqual(['i18n.js', 'legacy-names.js', 'hooks.js']);
    expect(html.indexOf('<!--CRM_NEXT_I18N-->')).toBeLessThan(html.indexOf('legacy-names.js'));
  });

  test('Triplan reads every core global under its earlier name, the same object as the neutral one', () => {
    const pairs = [...read('assets/crm-next/legacy-names.js').matchAll(/(CrmNext\w+): '(\w+)'/g)];
    expect(pairs.length).toBeGreaterThan(30);
    for (const [, neutral, old] of pairs) {
      const before = window[old], value = {neutral};
      window[neutral] = value;
      expect(window[old]).toBe(value);
      window[old] = before;
      expect(window[neutral]).toBe(before);
    }
    // A core file defines the neutral name; Triplan's code reads the earlier one.
    window.eval(read('assets/crm-next/format.js'));
    expect(window.TriplanNextFormat).toBe(window.CrmNextFormat);
    expect(window.TriplanNextFormat.date('2026-11-06')).toBe('06 novembre 2026');
    window.eval(read('assets/crm-next/vendor/segments.js'));
    window.eval(read('assets/crm-next/segments.js'));
    expect(window.PrototypeSegments).toBe(window.TriplanSegments);
    expect(typeof window.TriplanSegments.mount).toBe('function');
  });

  test('Triplan pages read the record helpers and the confirmation service under their earlier names', () => {
    for (const [file, neutral, old] of [['records.js', 'CrmNextRecords', 'PrototypeRecords'], ['record-actions.js', 'CrmNextRecordActions', 'PrototypeRecordActions'],
      ['vendor/contact-phone.js', 'CrmNextContactPhone', 'TriplanContactPhone']]) {
      window.eval(read(`assets/crm-next/${file}`));
      expect(window[old]).toBe(window[neutral]);
    }
    expect(window.PrototypeRecords.empty({title: 'Aucun départ', detail: ''})).toContain('Aucun départ');
    expect(typeof window.PrototypeRecordActions.enhance).toBe('function');
    expect(typeof window.TriplanContactPhone.validate).toBe('function');
    // On the CRM Next page the core copy defines the service; Triplan's edition editor reads TriplanConfirm.
    delete window.TriplanConfirm;
    window.eval(read('assets/crm-next/vendor/confirmations.js'));
    expect(typeof window.TriplanConfirm.ask).toBe('function');
    expect(window.TriplanConfirm).toBe(window.CrmNextConfirm);
    // When the classic service loaded first (classic pages, setup-triplan.js), the core copy finds it and keeps it.
    delete window.TriplanConfirm;
    window.eval(read('assets/js/admin/confirmations.js'));
    const classic = window.TriplanConfirm;
    window.eval(read('assets/crm-next/vendor/confirmations.js'));
    expect(window.CrmNextConfirm).toBe(classic);
  });

  test('Triplan pages read the table scripts under their earlier names; the classic adapters became hooks', () => {
    for (const file of ['vendor/date-range-presets.js', 'vendor/table-range-filters.js', 'vendor/table-framework.js', 'vendor/table-chrome.js'])
      window.eval(read(`assets/crm-next/${file}`));
    expect(typeof window.TriplanTableRangeFilters.dateControl).toBe('function');
    expect(window.TriplanDateRangePresets).toBe(window.CrmNextDateRangePresets);
    expect(window.TriplanTableRangeFilters).toBe(window.CrmNextTableRangeFilters);
    expect(typeof window.TriplanAdminDatatableFramework.mount).toBe('function');
    expect(window.TriplanAdminDatatableFramework).toBe(window.CrmNextTableFramework);
    expect(window.TriplanDatatableChrome).toBe(window.CrmNextTableChrome);
    // The classic leads page's TriplanMobileLeads and TriplanLeadTable: hooks nothing provides in CRM Next.
    document.body.innerHTML = '<div class="card"><table></table></div>';
    const dt = {_triplanTableElement: document.querySelector('table')};
    dt._triplanChrome = {dt, mobileOnly: true};
    const mobile = {isMobileTable: jest.fn(() => true), mount: jest.fn()}, decorator = {mount: jest.fn()};
    window.CrmNextHooks.provide('mobileTable', mobile);
    window.CrmNextHooks.provide('tableDecorator', decorator);
    expect(window.TriplanDatatableChrome.mount(dt)).toBe(dt._triplanChrome);
    expect(mobile.mount).toHaveBeenCalledWith(dt);
    expect(decorator.mount).toHaveBeenCalledWith(dt);
    window.CrmNextHooks.provide('mobileTable', undefined);
    window.CrmNextHooks.provide('tableDecorator', undefined);
    document.body.replaceChildren();
  });

  test('Triplan pages read the motion, copy and skeleton helpers and the record editor under their earlier names', () => {
    const media = window.matchMedia, uuid = Object.getOwnPropertyDescriptor(window.crypto, 'randomUUID');
    window.matchMedia = () => ({matches: false, addEventListener() {}, removeEventListener() {}});
    Object.defineProperty(window.crypto, 'randomUUID', {configurable: true, value: () => '12345678-1234-1234-1234-123456789012'});
    try {
      for (const file of ['vendor/motion.js', 'ui.js', 'record-editor.js']) window.eval(read(`assets/crm-next/${file}`));
    } finally {
      window.matchMedia = media;
      if (uuid) Object.defineProperty(window.crypto, 'randomUUID', uuid); else delete window.crypto.randomUUID;
    }
    expect(window.TriplanUiMotion).toBe(window.CrmNextUiMotion);
    expect(window.PrototypeMotion).toBe(window.CrmNextMotion);
    expect(typeof window.PrototypeMotion.animate).toBe('function');
    expect(window.PrototypeCopy).toBe(window.CrmNextCopy);
    expect(typeof window.PrototypeCopy.write).toBe('function');
    expect(window.PrototypeSkeleton).toBe(window.CrmNextSkeleton);
    expect(typeof window.PrototypeSkeleton.workspace).toBe('function');
    expect(window.TriplanNextEditor).toBe(window.CrmNextEditor);
    expect(typeof window.TriplanNextEditor.create).toBe('function');
  });
});

describe('portable tooling list', () => {
  const portable = JSON.parse(read('tests/crm-next-portable.json'));
  const front = JSON.parse(read('assets/crm-next/core-manifest.json'));

  test('tests/crm-next-portable.json names existing files and known modules, and no portable test reads Triplan code', () => {
    const listed = [...portable.docs, ...portable.tooling, portable.jest.setup, ...portable.phpunit, ...Object.values(portable.fixtures).flat(),
      ...Object.keys(portable.jest.suites), ...Object.keys(portable.python)];
    expect(listed.filter(rel => !fs.existsSync(path.resolve(__dirname, '../..', rel)))).toEqual([]);
    const needs = [...Object.values(portable.jest.suites), ...Object.values(portable.python)].flat().concat(Object.keys(portable.fixtures));
    expect(needs.filter(module => !front.modules[module])).toEqual([]);
    // A quick guard only: scripts/crm-next-portable-tree.py proves they run without any Triplan file.
    const triplan = /assets\/js\/admin\/|PrototypeLeadDetails|loyalty\.js/;
    const tests = [portable.jest.setup, ...Object.keys(portable.jest.suites), ...Object.keys(portable.python)];
    expect(tests.filter(rel => triplan.test(read(rel)))).toEqual([]);
  });
});
