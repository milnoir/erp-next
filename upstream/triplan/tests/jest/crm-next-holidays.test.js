/**
 * CRM Next public holidays (#1047): the core engine (holidays.js) with the Moroccan dataset (holidays/morocco.js)
 * gives the classic CRM's dates, names each holiday in the user's language, and an application that chooses no
 * dataset shows no holiday and no switch. See docs/crm-next-core.md#public-holidays.
 */
const fs = require('fs');
const path = require('path');

const read = rel => fs.readFileSync(path.resolve(__dirname, '../..', rel), 'utf8');
const i18n = read('assets/crm-next/i18n.js');
const engine = read('assets/crm-next/holidays.js');
const morocco = read('assets/crm-next/holidays/morocco.js');
const classic = read('assets/js/admin/editions/morocco-holidays.js');
const fields = list => list.map(({ date, name, provisional, kind }) => ({ date, name, provisional, kind }));

function load(i18nSettings) {
  window.TriplanNextConfig = { i18n: i18nSettings };
  window.eval(i18n);
  delete window.CrmNextHolidays;
  window.eval(engine);
}

afterEach(() => {
  delete window.CrmNextHolidays; delete window.TriplanMoroccoHolidays; delete window.TriplanNextConfig;
  window.eval(i18n);
  document.body.replaceChildren();
});

test('the Moroccan dataset gives the classic CRM dates and French names', () => {
  window.eval(classic);
  load({ holidays: ['morocco'] });
  window.eval(morocco);
  for (let year = 2023; year <= 2029; year++) {
    expect(fields(window.CrmNextHolidays.forYear(year))).toEqual(fields(window.TriplanMoroccoHolidays.forYear(year)));
  }
  expect(window.CrmNextHolidays.forYear(2026)).toHaveLength(18);
});

test('names and notes follow the user\'s language', () => {
  load({ locale: 'en', locales: ['fr', 'en'], holidays: ['morocco'] });
  window.eval(morocco);
  const year = window.CrmNextHolidays.forYear(2026);
  expect(year.find(holiday => holiday.date === '2026-01-01').name).toBe('New Year’s Day');
  expect(year.find(holiday => holiday.date === '2026-03-20')).toMatchObject({ name: 'Eid al-Fitr', provisional: false, kind: 'religious' });
  expect(year[0].notes).toEqual({ provisional: 'Provisional date — to be confirmed by the Moroccan authorities.', confirmed: 'Date confirmed in Morocco.' });
});

test('ready loads only the chosen datasets not yet registered', async () => {
  load({ holidays: ['morocco', '../core', 'Morocco'] });
  const script = jest.fn(async () => window.eval(morocco));
  await window.CrmNextHolidays.ready(script);
  expect(script.mock.calls).toEqual([['holidays/morocco.js']]);
  await window.CrmNextHolidays.ready(script);
  expect(script).toHaveBeenCalledTimes(1);
});

function calendarMarkup() {
  document.body.innerHTML = '<div id="root"><button data-editions-calendar-settings-toggle></button>'
    + '<section popover data-editions-calendar-settings><button></button><label class="holiday-option">Jours fériés au Maroc<input type="checkbox" data-editions-holidays-toggle></label><p data-editions-holidays-help>Aide</p></section>'
    + '<section id="details" popover data-editions-holiday-details><h2></h2><button></button><ul data-editions-holiday-list></ul></section></div>';
  return document.getElementById('root');
}

test('the switch is named after the chosen dataset, in the user\'s language', () => {
  load({ locale: 'en', locales: ['fr', 'en'], holidays: ['morocco'] });
  window.eval(morocco);
  const root = calendarMarkup();
  window.CrmNextHolidays.mount({ root });
  const option = root.querySelector('.holiday-option');
  expect(option.firstChild.nodeValue).toBe('Public holidays in Morocco');
  expect(option.hidden).toBe(false);
  expect(root.querySelector('[data-editions-holidays-toggle]').checked).toBe(true);
});

test('without a dataset there is no holiday and no switch', () => {
  load({ holidays: [] });
  window.eval(morocco);
  const root = calendarMarkup();
  const overlay = window.CrmNextHolidays.mount({ root });
  expect(window.CrmNextHolidays.forYear(2026)).toEqual([]);
  expect(root.querySelector('.holiday-option').hidden).toBe(true);
  expect(root.querySelector('[data-editions-holidays-help]').hidden).toBe(true);
  const cell = document.createElement('div'); cell.innerHTML = '<div class="fc-daygrid-day-top"></div>';
  overlay.dayCellDidMount({ el: cell, date: new Date(2026, 0, 1) });
  expect(cell.querySelector('[data-editions-holiday-label]')).toBeNull();
});
