/**
 * Triplan's side of portable CRM Next suites (#1096). These tests read Triplan application files (the classic
 * CRM, the shell page, the edition editor), so they stay here while the portable suites they came from
 * (crm-next-holidays, crm-next-assets, crm-next-collection-table) run in any CRM Next application.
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

describe('shell page', () => {
  afterEach(() => {
    delete window.TriplanNextConfig; delete window.currentUserPrefs;
    sessionStorage.clear();
  });

  test('the page bootstrap lets the account copy win over an older tab copy', () => {
    const html = read('assets/crm-next/index.html');
    const bootstrap = html.match(/<script>(var currentUser = String\(window\.TriplanNextConfig[^<]+)<\/script>/)[1];
    window.TriplanNextConfig = { user: { id: 7 }, prefs: { nextEditionsCols: [2] } };
    sessionStorage.setItem('triplan-next-table-7', JSON.stringify({ nextEditionsCols: [1], nextEditionsColsSort: { col: 'id', dir: 'desc' } }));
    window.eval(bootstrap);
    expect(window.currentUserPrefs).toEqual({ nextEditionsCols: [2], nextEditionsColsSort: { col: 'id', dir: 'desc' } });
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
