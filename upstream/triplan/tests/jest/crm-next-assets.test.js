const fs = require('fs'), path = require('path'), vm = require('vm');
const read = name => fs.readFileSync(path.resolve(__dirname, '../../assets/crm-next', name), 'utf8');
const settle = async () => {for (let i = 0; i < 20; i++) await Promise.resolve();};
const base = 'https://staging.triplan.ma/plugin/assets/crm-next/';
beforeEach(() => {
  document.head.innerHTML = ''; document.body.innerHTML = '';
  window.TriplanNextConfig = {assetBase: base, assetVersion: 'abc123', ajaxUrl: '/ajax', richNonce: 'nonce'};
  window.eval(read('assets.js'));
});
afterEach(() => {window.TriplanRichEditor?.destroy(); jest.restoreAllMocks(); delete window.TriplanNextAssets; delete window.TriplanRichEditor; delete window.tinymce; delete window.TriplanEditionTableEditor; delete window.TriplanConfirm; delete window.TriplanProviderLinkControls;});

test('bundle URLs replace stale versions and preserve other parameters and anchors', () => {
  expect(window.TriplanNextAssets.url('vendor/table.js?language=fr&v=old#section')).toBe(base + 'vendor/table.js?language=fr&v=abc123#section');
  expect(window.TriplanNextAssets.url(base + 'edition-data.js')).toBe(base + 'edition-data.js?v=abc123');
  window.TriplanNextConfig.assetVersion = 'def456';
  expect(window.TriplanNextAssets.url('edition-data.js')).toBe(base + 'edition-data.js?v=def456');
});

test('unrelated URLs remain unchanged and unversioned local previews still work', () => {
  for (const url of ['https://other.test/vendor.js', 'https://staging.triplan.ma/wp-admin/admin-post.php?action=image&id=3', 'data:image/png;base64,aaaa']) expect(window.TriplanNextAssets.url(url)).toBe(url);
  delete window.TriplanNextConfig.assetVersion;
  expect(window.TriplanNextAssets.url('app.js')).toBe(base + 'app.js');
});

test('every lazy table script uses the current bundle version', async () => {
  const urls = []; window.createAdminDatatableColumnFilterControl = jest.fn();
  jest.spyOn(document.head, 'append').mockImplementation(node => {urls.push(node.src); node.onload();});
  window.eval(read('collection-table.js'));
  await window.PrototypeCollectionTable.dependencies();
  expect(urls).toHaveLength(7);
  expect(urls.every(url => url.startsWith(base + 'vendor/') && new URL(url).searchParams.get('v') === 'abc123')).toBe(true);
  expect(urls).toContain(base + 'vendor/export.js?v=abc123');
});

test('edition editor scripts and styles use the same version', async () => {
  const urls = [], editor = {destroy: jest.fn(), isEditing: () => false, hasPending: () => false};
  document.body.innerHTML = '<main id="app"></main>';
  delete window.TriplanEditionTableEditor; delete window.TriplanConfirm; delete window.TriplanProviderLinkControls;
  jest.spyOn(document.head, 'append').mockImplementation(node => {
    urls.push(node.src);
    if (node.src.includes('vendor/edition-editor.js')) window.TriplanEditionTableEditor = jest.fn(() => editor);
    node.onload();
  });
  window.eval(read('edition-editor.js')); window.PrototypeEditionEditor.mount({get: jest.fn()});
  await window.PrototypeEditionEditor.ensure();
  expect(urls).toHaveLength(3);
  expect(urls.every(url => new URL(url).searchParams.get('v') === 'abc123')).toBe(true);
  expect([...document.querySelectorAll('[data-edition-style]')].map(node => node.href)).toEqual([base + 'vendor/edition-editor.css?v=abc123']);
  expect(document.querySelector('link[href*="vendor/confirmations.css"]')).toBeNull();
  window.PrototypeEditionEditor.destroy();
});

test('rich editor versions its engine, content CSS and nested TinyMCE dependencies', async () => {
  window.eval(read('live-rich-editor.js'));
  expect(window.triplanRichEditorConfig).toMatchObject({tinyBase: base + 'assets/tinymce', tinyScript: base + 'assets/tinymce/tinymce.min.js?v=abc123', contentCss: base + 'vendor/rich-content.css?v=abc123', cacheSuffix: '?v=abc123'});
  window.eval(read('vendor/rich-editor.js'));
  expect(window.TriplanRichEditor.settings().cache_suffix).toBe('?v=abc123');
  document.body.innerHTML = '<section data-wys-field><textarea data-wys-input hidden></textarea><div data-wys-editor contenteditable="true"><p>Draft</p></div></section>';
  window.TriplanRichEditor.init(); document.querySelector('[data-wys-editor]').dispatchEvent(new Event('focus')); await settle();
  expect(document.querySelector('script[src*="tinymce.min.js"]').src).toBe(base + 'assets/tinymce/tinymce.min.js?v=abc123');
});

test('export worker propagates its release query to every nested format dependency', async () => {
  const imports = [], self = {location: {search: '?v=abc123'}, TriplanTableExportFormats: {build: jest.fn(async () => 'blob')}, postMessage: jest.fn()};
  vm.runInNewContext(read('vendor/export-worker.js'), {self, importScripts: (...urls) => imports.push(...urls)});
  for (const format of ['xlsx', 'docx', 'pdf']) await self.onmessage({data: {format, headers: [], rows: []}});
  expect(imports).toEqual(['export-formats.js?v=abc123', 'table-export/jszip-3.10.2.min.js?v=abc123', 'table-export/jszip-3.10.2.min.js?v=abc123', 'table-export/pdfmake-0.3.12.min.js?v=abc123', 'table-export/pdfmake-0.3.12-fonts.js?v=abc123']);
  expect(self.postMessage).toHaveBeenCalledTimes(3);
});
