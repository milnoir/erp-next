/* Native popovers escape the table's scrolling header and close on outside click/Escape. */
(() => {
  const {t}=window.CrmNextI18n;
  function set(field, value, counts) {
    if (!field) return;
    const options = [...field.querySelectorAll('[data-pipe-value]')];
    const selected = options.find(option => option.dataset.pipeValue === value);
    for (const option of options) {
      option.setAttribute('aria-checked', String(option === selected));
      if (counts) option.querySelector('[data-pipe-count]').textContent = counts[option.dataset.pipeValue] ?? 0;
    }
    const label = selected?.querySelector('[data-pipe-label]').textContent;
    const caption = field.querySelector('[data-pipe-caption]');
    caption.className = selected?.querySelector('[data-pipe-label]').className || '';
    caption.textContent = value && label ? label : value === null ? t('Plusieurs') : field.dataset.caption;
    const trigger = field.querySelector('.crm-pipe-trigger');
    trigger.dataset.selection = value || '';
    trigger.setAttribute('aria-label', field.dataset.caption + (label ? ' · ' + label : ''));
    trigger.title = trigger.getAttribute('aria-label');
  }
  function position(menu) {
    const rect = menu.parentElement.querySelector('.crm-pipe-trigger').getBoundingClientRect();
    const below = window.innerHeight - rect.bottom - 12;
    const above = rect.top - 12;
    const placeAbove = below < Math.min(240, menu.scrollHeight) && above > below;
    menu.style.maxHeight = Math.max(44, placeAbove ? above : below) + 'px';
    menu.style.left = Math.max(6, Math.min(rect.left, window.innerWidth - menu.offsetWidth - 6)) + 'px';
    menu.style.top = (placeAbove ? Math.max(6, rect.top - menu.offsetHeight - 4) : rect.bottom + 4) + 'px';
  }
  document.addEventListener('toggle', event => {
    const menu = event.target;
    if (!menu.matches?.('.crm-pipe-menu')) return;
    const open = event.newState === 'open';
    menu.parentElement.querySelector('.crm-pipe-trigger').setAttribute('aria-expanded', String(open));
    if (open) {
      position(menu);
      (menu.querySelector('[aria-checked="true"]') || menu.querySelector('button'))?.focus({preventScroll:true});
    }
  }, true);
  document.addEventListener('keydown', event => {
    const field = event.target.closest?.('[data-pipe-field]');
    if (!field) return;
    const menu = field.querySelector('.crm-pipe-menu');
    if (!menu.matches(':popover-open')) {
      if (event.key === 'ArrowDown') { event.preventDefault(); menu.showPopover(); }
      return;
    }
    const options = [...menu.querySelectorAll('button')];
    const index = options.indexOf(event.target);
    const next = {ArrowDown:(index + 1) % options.length, ArrowUp:(index - 1 + options.length) % options.length, Home:0, End:options.length - 1}[event.key];
    if (next !== undefined) { event.preventDefault(); options[next].focus(); }
  });
  document.addEventListener('click', event => {
    const option = event.target.closest?.('[data-pipe-value]');
    if (!option) return;
    const field = option.closest('[data-pipe-field]');
    field.querySelector('.crm-pipe-menu').hidePopover();
    field.querySelector('.crm-pipe-trigger').focus({preventScroll:true});
    field.dispatchEvent(new CustomEvent('triplan:pipeline-select', {bubbles:true, detail:{group:field.dataset.pipeField, value:option.dataset.pipeValue}}));
  });
  window.addEventListener('resize', () => document.querySelectorAll('.crm-pipe-menu:popover-open').forEach(position));
  window.CrmNextPipelineDropdown = {set};
})();
