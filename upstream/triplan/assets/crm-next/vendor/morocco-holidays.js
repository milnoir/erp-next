/* Moroccan public holidays. Official sources and update procedure: docs/EDITION-HOLIDAYS.md. */
window.TriplanMoroccoHolidays = (() => {
  const fixed = [
    ['01-01', 'Nouvel An'], ['01-11', 'Manifeste de l’Indépendance'],
    ['01-14', 'Nouvel An amazigh', 2024], ['05-01', 'Fête du Travail'],
    ['07-30', 'Fête du Trône'], ['08-14', 'Récupération de Oued Eddahab'],
    ['08-20', 'Révolution du Roi et du Peuple'], ['08-21', 'Fête de la Jeunesse'],
    ['10-31', 'Fête de l’Unité', 2026], ['11-06', 'Anniversaire de la Marche Verte'],
    ['11-18', 'Fête de l’Indépendance'],
  ];
  const religious = [
    { id: 'moharram', month: 1, day: 1, duration: 1, name: 'Nouvel An hégirien' },
    { id: 'mawlid', month: 3, day: 12, duration: 2, name: 'Aïd Al-Mawlid' },
    { id: 'fitr', month: 10, day: 1, duration: 2, name: 'Aïd Al-Fitr' },
    { id: 'adha', month: 12, day: 10, duration: 2, name: 'Aïd Al-Adha' },
  ];
  // Key by Hijri year, not Gregorian year: a holiday can occur twice in one civil year.
  // Only replace forecasts after verifying a Moroccan official announcement (see docs).
  const confirmed = {
    '1447-fitr': '2026-03-20', '1447-adha': '2026-05-27',
    '1448-moharram': '2026-06-17', '1448-mawlid': '2026-08-25',
  };
  const cache = new Map();
  const dayMs = 86400000;
  const pad = number => String(number).padStart(2, '0');
  // FullCalendar uses local civil dates. Never turn its local midnight into a UTC date key.
  const dateKey = date => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  let hijri = null;
  try {
    const formatter = new Intl.DateTimeFormat('en', {
      calendar: 'islamic-civil', numberingSystem: 'latn', timeZone: 'UTC',
      year: 'numeric', month: 'numeric', day: 'numeric',
    });
    if (formatter.resolvedOptions().calendar === 'islamic-civil') hijri = formatter;
  } catch (_) { /* Fixed and confirmed holidays remain available without Hijri Intl support. */ }

  function forYear(year) {
    if (!Number.isInteger(year) || year < 1900 || year > 9998) return [];
    if (cache.has(year)) return cache.get(year);
    const result = fixed.filter(([, , since = 1900]) => year >= since).map(([date, name]) => ({
      date: `${year}-${date}`, name, provisional: false, kind: 'national',
    }));
    const addReligious = (holiday, start, provisional) => {
      for (let offset = 0; offset < holiday.duration; offset++) {
        const date = new Date(start + offset * dayMs).toISOString().slice(0, 10);
        if (!date.startsWith(`${year}-`)) continue;
        result.push({ date, name: holiday.name, provisional, kind: 'religious',
          day: offset + 1, duration: holiday.duration });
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
      addReligious(religious.find(holiday => key.endsWith(`-${holiday.id}`)), Date.parse(`${start}T00:00:00Z`), false);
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
    let visible = enabled !== false;
    let detailAnchor = null;
    root.append(settings, details);
    input.checked = visible;
    if (!hijri) settings.querySelector('[data-editions-holidays-help]').textContent = 'Les prévisions religieuses ne sont pas disponibles dans ce navigateur. Les fêtes nationales et les dates confirmées restent affichées.';
    const hide = element => { if (element.matches(':popover-open')) element.hidePopover(); };
    function position(popover, anchor) {
      const rect = anchor.getBoundingClientRect();
      popover.style.left = `${Math.max(8, Math.min(rect.right - popover.offsetWidth, window.innerWidth - popover.offsetWidth - 8))}px`;
      const top = Math.max(8, Math.min(rect.bottom + 6, window.innerHeight - popover.offsetHeight - 8));
      popover.style.top = `${top}px`;
      popover.style.maxHeight = `${Math.max(0, window.innerHeight - top - 8)}px`;
    }
    function showDetails(button, holidays, date) {
      detailAnchor = button;
      details.querySelector('h2').textContent = date.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
      const list = details.querySelector('[data-editions-holiday-list]');
      list.replaceChildren();
      holidays.forEach(holiday => {
        const item = document.createElement('li');
        const name = document.createElement('strong');
        name.textContent = holiday.name + (holiday.duration > 1 ? ` — ${holiday.day === 1 ? '1er' : '2e'} jour` : '');
        const status = document.createElement('span');
        status.textContent = holiday.provisional ? 'Date prévisionnelle — à confirmer par les autorités marocaines.'
          : holiday.kind === 'religious' ? 'Date confirmée au Maroc.' : 'Jour férié national — date fixe.';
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
      button.title = `${name}${provisional ? ' — Date prévisionnelle' : ''}`;
      button.setAttribute('aria-label', button.title);
      button.setAttribute('aria-haspopup', 'dialog');
      button.setAttribute('aria-controls', details.id);
      const text = document.createElement('span'); text.textContent = name; button.append(text);
      if (provisional) { const marker = document.createElement('small'); marker.textContent = 'Prévu'; button.append(marker); }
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
  return { forYear, dateKey, mount };
})();
