/* Segmented control: one pressed button, a sliding indicator and arrow-key navigation.
   Emits a bubbling `crm:segment` event with {value} when the selection changes. */
(() => {
  'use strict';
  const Crm = (window.Crm = window.Crm || {});
  const { esc, icon } = Crm.dom;

  /** items: [[value, label, iconName?]]. Icon-only buttons keep the label as accessible name. */
  function html(label, items, value, { name = '', className = '' } = {}) {
    return `<div class="crm-segments ${esc(className)}" role="group" aria-label="${esc(label)}" ${name ? `data-segment-name="${esc(name)}"` : ''}>
      <span class="crm-segment-indicator" aria-hidden="true"></span>
      ${items.map(([key, text, glyph]) => `<button type="button" data-segment-value="${esc(key)}" aria-pressed="${key === value}" tabindex="${key === value ? 0 : -1}"
        ${glyph ? `class="icon-only" aria-label="${esc(text)}" title="${esc(text)}"` : ''}>${glyph ? icon(glyph) : esc(text)}</button>`).join('')}</div>`;
  }

  function sync(group, value) {
    const buttons = [...group.querySelectorAll('[data-segment-value]')];
    if (value !== undefined) buttons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.segmentValue === value)));
    const selected = buttons.find((b) => b.getAttribute('aria-pressed') === 'true');
    const indicator = group.querySelector('.crm-segment-indicator');
    buttons.forEach((b) => { b.tabIndex = b === selected ? 0 : -1; });
    if (!selected || !indicator) return;
    indicator.style.width = `${selected.offsetWidth}px`;
    indicator.style.transform = `translateX(${selected.offsetLeft - 2}px)`;
  }

  function syncAll(root = document) { root.querySelectorAll('.crm-segments').forEach((group) => sync(group)); }

  function choose(button) {
    const group = button.closest('.crm-segments');
    if (!group || button.disabled || button.getAttribute('aria-pressed') === 'true') return;
    sync(group, button.dataset.segmentValue);
    group.dispatchEvent(new CustomEvent('crm:segment', { bubbles: true, detail: { value: button.dataset.segmentValue, name: group.dataset.segmentName || '' } }));
  }

  document.addEventListener('click', (event) => {
    const button = event.target.closest('.crm-segments > [data-segment-value]');
    if (button) choose(button);
  });
  document.addEventListener('keydown', (event) => {
    const button = event.target.closest?.('.crm-segments > [data-segment-value]');
    if (!button || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    const list = [...button.parentElement.querySelectorAll('[data-segment-value]:not(:disabled)')];
    const index = list.indexOf(button);
    const next = event.key === 'Home' ? list[0] : event.key === 'End' ? list.at(-1)
      : list[(index + (event.key === 'ArrowRight' ? 1 : -1) + list.length) % list.length];
    event.preventDefault();
    next.focus();
    choose(next);
  });
  new ResizeObserver(() => syncAll()).observe(document.documentElement);

  Crm.segments = { html, sync, syncAll };
})();
