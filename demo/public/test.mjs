// Smoke test the built browser runtime and the actual sample archive, without any hosting credentials.
import {strict as assert} from 'node:assert';
import {readFileSync, existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {loadPyodide} from 'pyodide';

const site = fileURLToPath(new URL('../../.starter/live/site/', import.meta.url));
const read = path => readFileSync(join(site, path), 'utf8');
const html = read('index.html');
const bundle = html.match(/<base href="\/(crm-[0-9a-f]+)\/">/)[1];
const config = JSON.parse(html.match(/window\.CrmNextConfig=(?:window\.\w+=)*(.+?);try\{/)[1]);
for (const [lang, file] of [['fr', 'index.html'], ['en', 'en.html']]) {
  const page = read(file);
  assert.ok(page.includes('<html lang="' + lang + '">'));
  assert.ok(page.includes('ERP Next') && page.includes(bundle));
  for (const [, path] of page.matchAll(/(?:src|href)="([^"]+\.(?:js|css))"/g)) {
    assert.ok(existsSync(join(site, bundle, path)), 'Missing ' + path);
  }
}
const titles = path => JSON.parse(read(path).match(/const titles = (\{.*?\});/)[1]);
assert.equal(titles('index.html').tasks, 'Tâches');
assert.equal(titles('en.html').tasks, 'Tasks');
assert.ok(config.allowedPages.includes('contacts'));
assert.equal(config.route.page, 'dashboard');
const sample = readFileSync(join(site, bundle, 'sample.zip'));
async function visitor() {
  const py = await loadPyodide();
  py.unpackArchive(new Uint8Array(sample), 'zip');
  return py.runPython('import request\nrequest');
}

function contacts(api, operation, values = {}) {
  const params = new URLSearchParams({action: 'crm_next_contacts', operation, nonce: config.nonce, ...values});
  const read = operation === 'list' || operation === 'read';
  const path = config.ajaxUrl + (read ? '?' + params : '');
  const bytes = new TextEncoder().encode(read ? '' : params.toString());
  const response = JSON.parse(api.handle(read ? 'GET' : 'POST', path, 'application/x-www-form-urlencoded', bytes, 'en'));
  const {success, data} = JSON.parse(response.body);
  assert.equal(success, true, data.message);
  return {...response, data};
}

const a = await visitor();
const b = await visitor();
const original = contacts(b, 'list').data.total;
const created = contacts(a, 'create', {request_key:'demo-smoke', payload:JSON.stringify({first_name:'Demo',last_name:'Isolated'})});
assert.equal(contacts(a, 'list').data.total, original + 1);
assert.equal(contacts(b, 'list').data.total, original);
const next = await visitor();
next.restore(created.snapshot);
const record = contacts(next, 'read', {id:created.data.id});
assert.equal(record.data.contact.last_name, 'Isolated');
assert.equal(JSON.parse(record.headers['X-Triplan-Record-Revisions'])[created.data.id], 1);
console.log('✓ French and English pages, assets, isolated contacts and cross-page restore');
