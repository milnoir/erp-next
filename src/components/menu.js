/* Anchored action menu (native popover). One menu at a time; opening never navigates or mutates.
   Keyboard: ArrowDown opens from the trigger; arrows/Home/End move; Escape returns focus; Tab closes. */
(() => {
  'use strict';
  const Crm = (window.Crm = window.Crm || {});
  const { esc, icon, anchor } = Crm.dom;
  let current = null;

  function close({ restoreFocus = false } = {}) {
    if (!current) return;
    const { menu, trigger } = current;
    current = null;
    trigger.setAttribute('aria-expanded', 'false');
    try { menu.hidePopover(); } catch { /* already closed */ }
    setTimeout(() => menu.remove(), 200);
    if (restoreFocus) trigger.focus();
  }

  /**
   * items: [{id, label, icon, danger, disabled, href, separator}]
   * onSelect(id) is called after the menu closes.
   */
  function open(trigger, items, onSelect, { align = 'end', label = '' } = {}) {
    if (current?.trigger === trigger) return close({ restoreFocus: true });
    close();
    const menu = document.createElement('div');
    menu.className = 'action-menu';
    menu.popover = 'auto';
    menu.setAttribute('role', 'menu');
    if (label) menu.setAttribute('aria-label', label);
    menu.innerHTML = items.map((item) => {
      if (item.separator) return '<hr>';
      const content = `${item.icon ? icon(item.icon) : '<i aria-hidden="true"></i>'}<span>${esc(item.label)}</span>`;
      const attrs = `role="menuitem" tabindex="-1" data-menu-id="${esc(item.id)}" class="${item.danger ? 'danger' : ''}" ${item.current ? 'aria-current="true"' : ''}`;
      return item.href ? `<a href="${esc(item.href)}" ${attrs}>${content}</a>` : `<button type="button" ${attrs} ${item.disabled ? 'disabled' : ''}>${content}</button>`;
    }).join('');
    document.body.append(menu);
    menu.addEventListener('toggle', (event) => { if (event.newState === 'closed' && current?.menu === menu) close(); });
    menu.showPopover();
    anchor(menu, trigger, { align });
    trigger.setAttribute('aria-expanded', 'true');
    current = { menu, trigger };
    const enabledItems = () => [...menu.querySelectorAll('[role="menuitem"]:not(:disabled)')];
    enabledItems()[0]?.focus({ preventScroll: true });

    menu.addEventListener('click', (event) => {
      const item = event.target.closest('[data-menu-id]');
      if (!item || item.disabled) return;
      if (item.tagName !== 'A') event.preventDefault();
      close({ restoreFocus: true });
      onSelect?.(item.dataset.menuId);
    });
    menu.addEventListener('keydown', (event) => {
      const list = enabledItems(), index = list.indexOf(document.activeElement);
      const move = (next) => { event.preventDefault(); list[(next + list.length) % list.length]?.focus(); };
      if (event.key === 'ArrowDown') move(index + 1);
      else if (event.key === 'ArrowUp') move(index - 1);
      else if (event.key === 'Home') move(0);
      else if (event.key === 'End') move(list.length - 1);
      else if (event.key === 'Escape') { event.preventDefault(); close({ restoreFocus: true }); }
      else if (event.key === 'Tab') close();
    });
  }

  addEventListener('resize', () => close());
  document.addEventListener('scroll', (event) => { if (current && !current.menu.contains(event.target)) close(); }, true);

  Crm.menu = { open, close, get isOpen() { return Boolean(current); } };
})();
