/* Public holidays on CRM Next calendars (#1047): the engine (fixed dates, religious dates computed with the
   Hijri calendar until a confirmed date replaces them) and the calendar overlay with its details popover.
   The dates come from the datasets the application chooses (TriplanNextConfig.i18n.holidays, files
   holidays/<name>.js); none means no overlay and no switch. See docs/crm-next-core.md#public-holidays. */
window.CrmNextHolidays = window.CrmNextHolidays || (() => {
  'use strict';
  const {t} = window.CrmNextI18n;
  const sets = new Map();
  const cache = new Map();
  const dayMs = 86400000;
  const pad = number => String(number).padStart(2, '0');
  // FullCalendar uses local civil dates. Never turn its local midnight into a UTC date key.
  const dateKey = date => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  // A dataset text is {fr, en}: the user's language, else the source language.
  const text = value => value && typeof value === 'object'
    ? String(value[window.CrmNextI18n.locale] ?? value[window.CrmNextI18n.source] ?? '') : String(value ?? '');
  const chosen = () => {
    const names = window.TriplanNextConfig?.i18n?.holidays;
    return (Array.isArray(names) ? names : []).filter(name => typeof name === 'string' && /^[a-z][a-z0-9-]*$/.test(name));
  };
  const active = () => chosen().map(name => sets.get(name)).filter(Boolean);
  let hijri = null;
  try {
    const formatter = new Intl.DateTimeFormat('en', {
      calendar: 'islamic-civil', numberingSystem: 'latn', timeZone: 'UTC',
      year: 'numeric', month: 'numeric', day: 'numeric',
    });
    if (formatter.resolvedOptions().calendar === 'islamic-civil') hijri = formatter;
  } catch (_) { /* Fixed and confirmed holidays remain available without Hijri Intl support. */ }

  /* holidays/<name>.js calls register(name, {label, provisionalNote, confirmedNote, fixed, religious, confirmed}):
     fixed [['MM-DD', name, sinceYear?]], religious [{id, month, day, duration, name}] in the Hijri calendar,
     confirmed {'<Hijri year>-<id>': 'YYYY-MM-DD'} (key by Hijri year: a holiday can occur twice in one civil year).
     Texts are {fr, en}. */
  function register(name, data) { sets.set(name, data); cache.clear(); }
  /* Loads the chosen datasets with the page's script loader. */
  function ready(script) { return Promise.all(chosen().filter(name => !sets.has(name)).map(name => script(`holidays/${name}.js`))); }

  function forYear(year) {
    if (!Number.isInteger(year) || year < 1900 || year > 9998) return [];
    if (cache.has(year)) return cache.get(year);
    const result = [];
    active().forEach(set => {
      const notes = {provisional: text(set.provisionalNote), confirmed: text(set.confirmedNote)};
      const religious = set.religious || [], confirmed = set.confirmed || {};
      (set.fixed || []).filter(([, , since = 1900]) => year >= since).forEach(([date, name]) => {
        result.push({ date: `${year}-${date}`, name: text(name), provisional: false, kind: 'national', notes });
      });
      const addReligious = (holiday, start, provisional) => {
        for (let offset = 0; offset < holiday.duration; offset++) {
          const date = new Date(start + offset * dayMs).toISOString().slice(0, 10);
          if (!date.startsWith(`${year}-`)) continue;
          result.push({ date, name: text(holiday.name), provisional, kind: 'religious',
            day: offset + 1, duration: holiday.duration, notes });
        }
      };
      // Include the previous day so a two-day holiday straddling New Year is retained.
      if (hijri) {
        for (let time = Date.UTC(year, 0, 0); time < Date.UTC(year + 1, 0, 1); time += dayMs) {
          const parts = Object.fromEntries(hijri.formatToParts(new Date(time)).map(part => [part.type, part.value]));
          religious.forEach(holiday => {
            if (+parts.month === holiday.month && +parts.day === holiday.day && !confirmed[`${parts.year}-${holiday.id}`]) {
              addReligious(holiday, time, true);
            }
          });
        }
      }
      Object.entries(confirmed).forEach(([key, start]) => {
        const holiday = religious.find(item => key.endsWith(`-${item.id}`));
        if (holiday) addReligious(holiday, Date.parse(`${start}T00:00:00Z`), false);
      });
    });
    result.sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name));
    if (cache.size >= 12) cache.delete(cache.keys().next().value);
    cache.set(year, result);
    return result;
  }

  function mount({ root, enabled = true, onChange = () => {}, onLayout = () => {} }) {
    const settingsButton = root.querySelector('[data-editions-calendar-settings-toggle]');
    const settings = root.querySelector('[data-editions-calendar-settings]');
    const input = root.querySelector('[data-editions-holidays-toggle]');
    const details = root.querySelector('[data-editions-holiday-details]');
    if (!settingsButton || !settings || !input || !details) return null;
    const cells = new Map();
    const shown = active();
    let visible = shown.length > 0 && enabled !== false;
    let detailAnchor = null;
    root.append(settings, details);
    input.checked = visible;
    const option = input.closest('label'), help = settings.querySelector('[data-editions-holidays-help]');
    // The switch names the chosen datasets; without one, there is nothing to show or switch.
    const label = shown.map(set => text(set.label)).filter(Boolean).join(' / ');
    if (option?.firstChild?.nodeType === Node.TEXT_NODE && label) option.firstChild.nodeValue = label;
    if (!shown.length) { if (option) option.hidden = true; if (help) help.hidden = true; }
    else if (!hijri && help) help.textContent = t('Les prévisions religieuses ne sont pas disponibles dans ce navigateur. Les fêtes nationales et les dates confirmées restent affichées.');
    const hide = element => { if (element.matches(':popover-open')) element.hidePopover(); };
    function position(popover, anchor) {
      const rect = anchor.getBoundingClientRect();
      popover.style.left = `${Math.max(8, Math.min(rect.right - popover.offsetWidth, window.innerWidth - popover.offsetWidth - 8))}px`;
      const top = Math.max(8, Math.min(rect.bottom + 6, window.innerHeight - popover.offsetHeight - 8));
      popover.style.top = `${top}px`;
      popover.style.maxHeight = `${Math.max(0, window.innerHeight - top - 8)}px`;
    }
    const dayName = holiday => holiday.duration > 1
      ? (holiday.day === 1 ? t('{name} — 1er jour', {name: holiday.name}) : t('{name} — {day}e jour', {name: holiday.name, day: holiday.day}))
      : holiday.name;
    function showDetails(button, holidays, date) {
      detailAnchor = button;
      details.querySelector('h2').textContent = date.toLocaleDateString(window.CrmNextI18n.intl, { day: 'numeric', month: 'long', year: 'numeric' });
      const list = details.querySelector('[data-editions-holiday-list]');
      list.replaceChildren();
      holidays.forEach(holiday => {
        const item = document.createElement('li');
        const name = document.createElement('strong');
        name.textContent = dayName(holiday);
        const status = document.createElement('span');
        status.textContent = holiday.provisional ? holiday.notes.provisional
          : holiday.kind === 'religious' ? holiday.notes.confirmed : t('Jour férié national — date fixe.');
        item.append(name, status); list.append(item);
      });
      hide(settings);
      details.showPopover(); position(details, button);
      details.querySelector('button').focus();
    }
    function paint(info) {
      info.el.querySelector('[data-editions-holiday-label]')?.remove();
      if (!visible) return;
      const holidays = forYear(info.date.getFullYear()).filter(holiday => holiday.date === dateKey(info.date));
      const top = info.el.querySelector('.fc-daygrid-day-top');
      if (!holidays.length || !top) return;
      const button = document.createElement('button');
      button.type = 'button'; button.className = 'crm-editions-holiday-label';
      button.dataset.editionsHolidayLabel = '';
      const provisional = holidays.some(holiday => holiday.provisional);
      button.classList.toggle('is-provisional', provisional);
      const name = holidays.map(holiday => holiday.name).join(' / ');
      button.title = provisional ? t('{name} — Date prévisionnelle', {name}) : name;
      button.setAttribute('aria-label', button.title);
      button.setAttribute('aria-haspopup', 'dialog');
      button.setAttribute('aria-controls', details.id);
      const label = document.createElement('span'); label.textContent = name; button.append(label);
      if (provisional) { const marker = document.createElement('small'); marker.textContent = t('Prévu'); button.append(marker); }
      button.addEventListener('click', event => { event.stopPropagation(); showDetails(button, holidays, info.date); });
      // Keep the holiday in the day header; CSS reserves its band across the week
      // so an edition starting on another day cannot cover it.
      top.append(button);
    }
    input.addEventListener('change', () => {
      visible = input.checked; hide(details);
      cells.forEach(paint); onChange(visible); onLayout();
    });
    settings.addEventListener('toggle', event => {
      const open = event.newState === 'open';
      settingsButton.setAttribute('aria-expanded', String(open));
      if (open) { hide(details); position(settings, settingsButton); input.focus(); }
    });
    [settings, details].forEach(popover => {
      const close = () => {
        hide(popover);
        const anchor = popover === settings ? settingsButton : detailAnchor;
        if (anchor?.isConnected) anchor.focus();
      };
      popover.querySelector('button').addEventListener('click', close);
      popover.addEventListener('keydown', event => {
        if (event.key === 'Escape') { event.preventDefault(); close(); }
      });
    });
    window.addEventListener('resize', () => { hide(settings); hide(details); });
    return {
      // FullCalendar also calls this hook for its overflow popover without a cell element.
      dayCellDidMount(info) { if (!info.el) return; cells.set(info.el, info); paint(info); },
      dayCellWillUnmount(info) { cells.delete(info.el); hide(details); },
      sync(view) {
        settingsButton.hidden = view !== 'calendar';
        if (view !== 'calendar') { hide(settings); hide(details); }
      },
    };
  }
  return { register, ready, forYear, dateKey, mount };
})();
