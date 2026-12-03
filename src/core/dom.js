/* DOM helpers shared by every component. No framework, no global side effects. */
(() => {
  'use strict';
  const Crm = (window.Crm = window.Crm || {});
  const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

  Crm.dom = {
    $: (selector, root = document) => root.querySelector(selector),
    $$: (selector, root = document) => [...root.querySelectorAll(selector)],
    /** Escape any value for safe insertion into HTML text or attributes. */
    esc: (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ESCAPES[c]),
    /** Font Awesome icon markup; `name` is the icon without the `fa-` prefix. */
    icon: (name, style = 'solid') => `<i class="fa-${style} fa-${Crm.dom.esc(name)}" aria-hidden="true"></i>`,
    /** Accent- and case-insensitive comparison key for client-side search. */
    normalize: (value) => String(value ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase(),
    initials: (name) => String(name || '?').trim().split(/\s+/).slice(0, 2).map((part) => part[0] || '').join('').toUpperCase() || '?',
    /** Position a fixed floating element next to its trigger, inside the viewport. */
    anchor(panel, trigger, { align = 'start', gap = 6 } = {}) {
      const rect = trigger.getBoundingClientRect();
      const width = panel.offsetWidth, height = panel.offsetHeight;
      let left = align === 'end' ? rect.right - width : rect.left;
      let top = rect.bottom + gap;
      if (align === 'side') { left = rect.right + gap; top = rect.top; }
      left = Math.max(8, Math.min(left, innerWidth - width - 8));
      if (top + height > innerHeight - 8) top = Math.max(8, (align === 'side' ? innerHeight : rect.top) - height - gap);
      panel.style.left = `${Math.round(left)}px`;
      panel.style.top = `${Math.round(top)}px`;
    },
  };
})();
