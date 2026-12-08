/* CRM Next « Tarifs transport » (#871): adapter over the bundled grid engine; the « Prestataires » view is the directory (#645). */
const fs = require('fs'), path = require('path');
const read = name => fs.readFileSync(path.resolve(__dirname, '../../assets/crm-next', name), 'utf8');
const settle = async () => { for (let i = 0; i < 12; i++) await new Promise(resolve => setTimeout(resolve, 0)); };

const grid = () => ({
  destinations: [{ id: 10, name: 'Agafay', status: 'publish' }, { id: 11, name: 'Sahara', status: 'draft' }],
  capacities: [17, 20],
  providers: [{ id: 1, name: 'Toyour', formula: 'product', editable: true, amount: '', perPerson: false, capacities: [17], applies: [10], prices: { 10: { 17: '5100' } }, priceDates: { 10: { 17: '2026-11-18T09:30:00Z' } } }],
});

let calls, gridResponse, saveResponse, notices;
const json = (data, ok = true, status = 200) => Promise.resolve({ ok, status, json: async () => ({ success: ok, data }) });
const cell = (provider, destination, capacity) => document.querySelector(`[data-provider="${provider}"][data-destination="${destination}"][data-capacity="${capacity}"]`);
const config = tab => ({ ajaxUrl: '/wp-admin/admin-ajax.php', nonce: 'n', user: { id: 7 }, prefs: {}, route: { query: tab ? { tab } : {} } });
const mount = (tab, extra = {}) => window.TriplanNextPrestataires.mount(document.querySelector('#host'), { config: { ...config(tab), ...extra }, notice: message => notices.push(message) });

beforeAll(() => {
  window.eval(read('vendor/segments.js')); window.eval(read('segments.js'));
  window.eval(read('vendor/transport-prices.js')); window.eval(read('prestataires-page.js'));
});

beforeEach(() => {
  jest.useRealTimers();
  document.body.innerHTML = '<main id="host"></main>';
  history.replaceState(null, '', '/CRM/prestataires');
  calls = []; notices = []; gridResponse = () => json(grid()); saveResponse = () => json({ provider: { ...grid().providers[0], prices: { 10: { 17: '5300' } } } });
  window.PrototypeRecords = { empty: ({ title, detail, action }) => `<div class="empty-state"><strong>${title}</strong><p>${detail}</p>${action ? `<button data-action="${action}">Réessayer</button>` : ''}</div>` };
  window.PrototypeControls = { enhance: jest.fn(), release: jest.fn() };
  global.fetch = jest.fn((url, { body }) => {
    const params = Object.fromEntries(body.entries()); calls.push(params);
    if (params.action === 'triplan_next_table_preferences') return json({ saved: true });
    return params.operation === 'read' ? gridResponse() : saveResponse();
  });
});

test('the grid loads on mount; the Prestataires segment hands back to the directory (#645)', async () => {
  const onView = jest.fn();
  const page = window.TriplanNextPrestataires.mount(document.querySelector('#host'), { config: config(), notice: message => notices.push(message), onView });
  await page.ready; await settle();
  expect(document.querySelector('.prestataires-pending')).toBeNull();
  expect(document.querySelector('.crm-price-grid').hidden).toBe(false);
  expect(calls[0]).toMatchObject({ action: 'triplan_transport_price_grid', operation: 'read', nonce: 'n' });
  expect(cell(1, 10, 17).textContent).toContain('MAD');
  // Rate date (#877) under the amount, from the same engine.
  expect(cell(1, 10, 17).querySelector('.crm-price-grid__date').textContent).toMatch(/^18 nov\.? 2026$/);
  expect(cell(1, 10, 20).classList.contains('is-missing')).toBe(true);
  expect(window.PrototypeControls.enhance).toHaveBeenCalledWith(document.querySelector('.prestataires-tools'));
  document.querySelector('[data-segment-value="prestataires"]').click();
  expect(onView).toHaveBeenCalledWith('prestataires');
  // The table stays mounted and selected while the app shows the directory.
  expect(document.querySelector('.prestataires-views [aria-pressed="true"]').dataset.segmentValue).toBe('tarifs-transport');
  // A hidden table skips the shared heartbeat.
  const reads = calls.filter(call => call.operation === 'read').length;
  document.querySelector('#host').hidden = true;
  await page.heartbeat();
  expect(calls.filter(call => call.operation === 'read').length).toBe(reads);
});

test('a layout change is saved to the account preferences', async () => {
  jest.useFakeTimers({ doNotFake: ['setImmediate', 'queueMicrotask', 'nextTick'] });
  const page = mount('tarifs-transport');
  await jest.runOnlyPendingTimersAsync(); await page.ready;
  const rows = document.querySelector('[data-grid-dimension="rows"]');
  rows.value = 'destination'; rows.dispatchEvent(new Event('change'));
  await jest.advanceTimersByTimeAsync(500);
  const pref = calls.find(call => call.action === 'triplan_next_table_preferences');
  expect(pref).toMatchObject({ operation: 'save', user_id: '7' });
  expect(JSON.parse(pref.patch)).toEqual({ nextTransportPriceGrid: { rows: 'destination', columns: 'capacity', filter: 'provider', value: 0 } });
  expect(window.PrototypeControls.release).toHaveBeenCalled();
});

test('saves answer with a notice; a failure keeps an inline alert and Reprendre', async () => {
  const page = mount('tarifs-transport');
  await page.ready; await settle();
  const edit = value => { cell(1, 10, 17).querySelector('[data-grid-edit]').click(); cell(1, 10, 17).querySelector('input').value = value; cell(1, 10, 17).querySelector('form').requestSubmit(); };
  edit('5300'); await settle();
  expect(notices).toEqual(['Tarif enregistré.']);
  expect(cell(1, 10, 17).textContent).toMatch(/5\D?300/);
  saveResponse = () => json({ message: 'Ce tarif a changé entre-temps. Le tableau a été actualisé.' }, false, 409);
  edit('5400'); await settle();
  const status = document.querySelector('[data-grid-status]');
  expect(status.getAttribute('role')).toBe('alert');
  expect(status.textContent).toContain('utilisez Reprendre');
  expect(notices.at(-1)).toBe('Ce tarif a changé entre-temps. Le tableau a été actualisé.');
  expect(cell(1, 10, 17).querySelector('[data-grid-retry]')).not.toBeNull();
});

test('a first load failure offers a retry, and the heartbeat skips a busy grid', async () => {
  gridResponse = () => Promise.reject(new TypeError('offline'));
  const page = mount('tarifs-transport');
  await page.ready; await settle();
  const blank = document.querySelector('[data-grid-empty]');
  expect(blank.hidden).toBe(false);
  expect(blank.textContent).toContain('Connexion impossible');
  gridResponse = () => json(grid());
  blank.querySelector('[data-action="retry-transport-grid"]').click();
  await settle();
  expect(blank.hidden).toBe(true);
  expect(cell(1, 10, 17)).not.toBeNull();
  const reads = () => calls.filter(call => call.operation === 'read').length;
  const before = reads();
  cell(1, 10, 17).querySelector('[data-grid-edit]').click();
  expect(page.busy()).toBe(true);
  await page.heartbeat();
  expect(reads()).toBe(before);
  cell(1, 10, 17).querySelector('input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  await page.heartbeat(); await settle();
  expect(reads()).toBe(before + 1);
  // A failed background read warns with Réessayer; the next good read clears it, even unchanged.
  gridResponse = () => Promise.reject(new TypeError('offline'));
  await page.heartbeat(); await settle();
  const status = document.querySelector('[data-grid-status]');
  expect(status.getAttribute('role')).toBe('alert');
  expect(status.querySelector('button').textContent).toBe('Réessayer');
  gridResponse = () => json(grid());
  await page.heartbeat(); await settle();
  expect(status.textContent).toBe('');
});

test('search and the cell menu (#870) answer with the new interface notices', async () => {
  const page = mount('tarifs-transport');
  await page.ready; await settle();
  const toggle = document.querySelector('[data-grid-search-toggle]'), input = document.querySelector('[data-grid-search]');
  toggle.click();
  expect(input.hidden).toBe(false);
  input.value = 'zzz'; input.dispatchEvent(new Event('input'));
  expect(document.querySelector('[data-grid-table] .crm-price-grid__empty').textContent).toContain('Aucun résultat pour « zzz »');
  expect(document.querySelector('[data-grid-empty]').hidden).toBe(true);
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  expect(input.hidden).toBe(true);
  expect(cell(1, 10, 17)).not.toBeNull();

  const menu = () => document.querySelector('.crm-price-grid__context');
  const reads = () => calls.filter(call => call.operation === 'read').length;
  const rightClick = td => td.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 40, clientY: 60 }));
  const filter = document.querySelector('[data-grid-filter]');
  filter.value = '11'; filter.dispatchEvent(new Event('change'));
  rightClick(cell(1, 11, 17));
  expect(menu().hidden).toBe(false);
  expect(page.busy()).toBe(true);
  const before = reads();
  await page.heartbeat();
  expect(reads()).toBe(before);
  saveResponse = () => json({ provider: { ...grid().providers[0], applies: [10, 11] } });
  menu().querySelector('[data-grid-applies]').click(); await settle();
  // The filter change also saves the layout after a 400 ms debounce; on a loaded run that
  // preference request can land after this one, so read the last grid request, not the last call.
  const applicability = calls.filter(call => call.action === 'triplan_transport_price_grid').at(-1);
  expect(applicability).toMatchObject({ operation: 'applicability' });
  expect(JSON.parse(applicability.input)).toEqual({ provider: 1, destination: 11, applies: true, expected: false });
  expect(notices.at(-1)).toBe('Toyour est maintenant applicable à Sahara · brouillon.');
  expect(cell(1, 11, 17).classList.contains('is-inapplicable')).toBe(false);

  saveResponse = () => json({ message: 'L’applicabilité a changé entre-temps. Le tableau a été actualisé.' }, false, 409);
  rightClick(cell(1, 11, 20));
  menu().querySelector('[data-grid-applies]').click(); await settle();
  const status = document.querySelector('[data-grid-status]');
  expect(status.getAttribute('role')).toBe('alert');
  expect(status.textContent).toBe('L’applicabilité a changé entre-temps. Le tableau a été actualisé.');
  expect(notices.at(-1)).toBe('L’applicabilité a changé entre-temps. Le tableau a été actualisé.');
});

test('the cheapest rate and rates above the destination budget keep their tones (#890)', async () => {
  gridResponse = () => json({
    destinations: [{ id: 10, name: 'Agafay', status: 'publish', budgets: { 17: '5200' } }],
    capacities: [17],
    providers: [
      { id: 1, name: 'Toyour', formula: 'product', editable: true, amount: '', perPerson: false, capacities: [17], applies: [10], prices: { 10: { 17: '5100' } } },
      { id: 2, name: 'Faziou', formula: 'product', editable: true, amount: '', perPerson: false, capacities: [17], applies: [10], prices: { 10: { 17: '5600' } } },
    ],
  });
  const page = mount('tarifs-transport');
  await page.ready; await settle();
  expect(cell(1, 10, 17).classList.contains('is-cheapest')).toBe(true);
  expect(cell(2, 10, 17).classList.contains('is-over-budget')).toBe(true);
  expect(cell(2, 10, 17).querySelector('button').getAttribute('aria-label')).toContain('hors budget');
  expect(document.querySelector('.crm-price-grid__legend .crm-price-grid__swatch.is-cheapest')).not.toBeNull();
  expect(document.querySelector('.crm-price-grid__legend .crm-price-grid__swatch.is-over-budget')).not.toBeNull();
});

test('the destination Budget line (#900) leads the transporteurs; administrators edit it', async () => {
  const withBudget = editable => ({ ...grid(), budgetEditable: editable, destinations: [{ id: 10, name: 'Agafay', status: 'publish', budgets: { 17: '5200' } }] });
  gridResponse = () => json(withBudget(true));
  saveResponse = () => json({ destination: { id: 10, budgets: { 17: '5000' } } });
  const page = mount('tarifs-transport');
  await page.ready; await settle();
  const first = document.querySelector('[data-grid-table] tbody tr');
  expect(first.classList.contains('is-budget-line')).toBe(true);
  expect(first.querySelector('th').classList.contains('is-budget')).toBe(true);
  expect(first.querySelector('th .fa-wallet')).not.toBeNull();
  expect(cell(0, 10, 17).textContent).toMatch(/5\D?200/);
  cell(0, 10, 17).querySelector('[data-grid-edit]').click();
  cell(0, 10, 17).querySelector('input').value = '5000';
  cell(0, 10, 17).querySelector('form').requestSubmit();
  await settle();
  const sent = calls.find(call => call.operation === 'budget');
  expect(JSON.parse(sent.input)).toMatchObject({ destination: 10, capacity: 17, expected: '5200' });
  expect(Number(JSON.parse(sent.input).budget)).toBe(5000);
  expect(notices.at(-1)).toBe('Budget enregistré.');
  expect(cell(0, 10, 17).textContent).toMatch(/5\D?000/);
  expect(document.querySelector('.crm-price-grid__legend .fa-wallet')).not.toBeNull();
  page.destroy();

  document.body.innerHTML = '<main id="host"></main>';
  gridResponse = () => json(withBudget(false));
  const reader = mount('tarifs-transport');
  await reader.ready; await settle();
  expect(cell(0, 10, 17).classList.contains('is-locked')).toBe(true);
  expect(cell(0, 10, 17).querySelector('[data-grid-edit]')).toBeNull();
});
