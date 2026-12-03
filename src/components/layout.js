/* Split layout geometry: list width, pane order and full-width modes, remembered per page.
   Page adapters own data; this file owns pane behavior only. */
(() => {
  'use strict';
  const Crm = (window.Crm = window.Crm || {});
  const { $ } = Crm.dom;
  const MIN_LIST = 300, MIN_RECORD = 380;

  let layout, resizer, page = null, profile = { width: 326, swapped: false, mode: 'split' };
  const listeners = new Set();

  const gap = () => parseFloat(getComputedStyle(layout).getPropertyValue('--workspace-gap')) || 12;
  const maxWidth = () => Math.max(MIN_LIST, layout.clientWidth - MIN_RECORD - gap());

  function apply() {
    const app = $('#app');
    const actual = Math.min(Math.max(profile.width, MIN_LIST), maxWidth());
    layout.style.setProperty('--pane-width', `${actual}px`);
    layout.classList.toggle('is-swapped', profile.swapped);
    app.classList.toggle('table-view', profile.mode === 'table');
    app.classList.toggle('record-view', profile.mode === 'record');
    resizer.setAttribute('aria-valuemin', String(MIN_LIST));
    resizer.setAttribute('aria-valuemax', String(Math.round(maxWidth())));
    resizer.setAttribute('aria-valuenow', String(Math.round(actual)));
    resizer.setAttribute('aria-valuetext', `${Math.round(actual)} px`);
    document.querySelectorAll('[data-action="maximize-list"]').forEach((b) => b.setAttribute('aria-pressed', String(profile.mode === 'table')));
    document.querySelectorAll('[data-action="maximize-record"]').forEach((b) => b.setAttribute('aria-pressed', String(profile.mode === 'record')));
    listeners.forEach((fn) => fn(profile));
  }

  function persist() { if (page) Crm.store.prefs.set(`layout:${page}`, profile); }

  function setWidth(width) { profile.width = Math.round(Math.max(MIN_LIST, Math.min(width, maxWidth()))); apply(); }

  function init() {
    layout = $('#split-layout');
    resizer = $('#pane-resizer');
    resizer.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) return;
      event.preventDefault();
      resizer.setPointerCapture(event.pointerId);
      resizer.focus({ preventScroll: true });
      Crm.motion.stop();
      const start = event.clientX, original = $('.list-pane').getBoundingClientRect().width;
      document.body.classList.add('resizing-panes');
      document.documentElement.classList.add('layout-resizing');
      const move = (e) => setWidth(original + (e.clientX - start) * (profile.swapped ? -1 : 1));
      const end = () => {
        resizer.removeEventListener('pointermove', move);
        document.body.classList.remove('resizing-panes');
        document.documentElement.classList.remove('layout-resizing');
        persist();
      };
      resizer.addEventListener('pointermove', move);
      resizer.addEventListener('lostpointercapture', end, { once: true });
    });
    resizer.addEventListener('keydown', (event) => {
      const step = event.shiftKey ? 64 : 16, direction = profile.swapped ? -1 : 1;
      const keys = { ArrowLeft: -step * direction, ArrowRight: step * direction };
      if (event.key in keys) setWidth(profile.width + keys[event.key]);
      else if (event.key === 'Home') setWidth(MIN_LIST);
      else if (event.key === 'End') setWidth(maxWidth());
      else return;
      event.preventDefault();
      persist();
    });
    new ResizeObserver(() => apply()).observe(layout);
  }

  Crm.layout = {
    init,
    /** Switch to a page's remembered geometry. */
    use(pageId, defaults = {}) {
      page = pageId;
      profile = { width: 326, swapped: false, mode: 'split', ...defaults, ...(Crm.store.prefs.get(`layout:${pageId}`) || {}) };
      apply();
    },
    get mode() { return profile.mode; },
    setMode(mode) { profile.mode = profile.mode === mode ? 'split' : mode; persist(); apply(); },
    swap() { Crm.motion.layout([$('.list-pane'), $('.workspace')], () => { profile.swapped = !profile.swapped; apply(); }); persist(); },
    reset() { Crm.store.prefs.remove(`layout:${page}`); profile = { width: 326, swapped: false, mode: 'split' }; apply(); },
    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  };
})();
