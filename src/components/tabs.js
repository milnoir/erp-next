/* Open-record tabs. Keyed nodes survive ordinary refreshes, so focus and entrance motion are not replayed.
   Pointer drag and Alt+Arrow reorder; a genuinely new tab gets the 180 ms pointer entrance. */
(() => {
  'use strict';
  const Crm = (window.Crm = window.Crm || {});
  const { esc, icon } = Crm.dom;
  const t = (...args) => Crm.i18n.t(...args);

  function create({ rail, onSelect, onClose, onReorder }) {
    const nodes = new Map();
    let drag = null;

    function build(tab) {
      const node = document.createElement('div');
      node.className = 'record-tab';
      node.dataset.tabKey = tab.key;
      node.innerHTML = `<button type="button" class="tab-label"></button><button type="button" class="icon-button tab-close">${icon('xmark')}</button>`;
      return node;
    }

    function update(node, tab, current) {
      const label = node.querySelector('.tab-label');
      label.innerHTML = `${esc(tab.label)}${tab.dirty ? `<span class="tab-dirty" title="${esc(t('tabs.unsaved'))}"></span>` : ''}`;
      label.title = tab.label;
      label.setAttribute('aria-label', tab.dirty ? `${tab.label}, ${t('tabs.unsaved')}` : tab.label);
      node.classList.toggle('current', current);
      if (current) label.setAttribute('aria-current', 'true'); else label.removeAttribute('aria-current');
      label.tabIndex = current ? 0 : -1;
      const close = node.querySelector('.tab-close');
      close.setAttribute('aria-label', t('tabs.close', { name: tab.label }));
      close.title = t('tabs.close', { name: tab.label });
    }

    /** list: [{key, label, dirty}] in display order. newKey marks a genuinely new tab. */
    function sync(list, currentKey, { newKey = null } = {}) {
      const keep = new Set(list.map((tab) => tab.key));
      nodes.forEach((node, key) => { if (!keep.has(key)) { node.remove(); nodes.delete(key); } });
      list.forEach((tab, index) => {
        let node = nodes.get(tab.key);
        if (!node) { node = build(tab); nodes.set(tab.key, node); }
        update(node, tab, tab.key === currentKey);
        if (rail.children[index] !== node) rail.insertBefore(node, rail.children[index] || null);
      });
      if (!currentKey && list.length) rail.querySelector('.tab-label').tabIndex = 0;
      const current = nodes.get(currentKey);
      if (current) {
        const left = current.offsetLeft - (rail.clientWidth - current.offsetWidth) / 2;
        rail.scrollTo({ left, behavior: Crm.motion.enabled() ? 'smooth' : 'auto' });
      }
      if (newKey && nodes.get(newKey)) {
        Crm.motion.animate(nodes.get(newKey), [{ opacity: 0, transform: 'translateY(4px) scale(.96)' }, { opacity: 1, transform: 'none' }], { duration: 180 });
      }
    }

    const order = () => [...rail.children].map((node) => node.dataset.tabKey);
    const overflowing = () => rail.scrollWidth > rail.clientWidth + 1;

    rail.addEventListener('click', (event) => {
      if (drag?.moved) return;
      const node = event.target.closest('.record-tab');
      if (!node) return;
      if (event.target.closest('.tab-close')) onClose(node.dataset.tabKey);
      else onSelect(node.dataset.tabKey);
    });
    rail.addEventListener('auxclick', (event) => {
      const node = event.target.closest('.record-tab');
      if (node && event.button === 1) { event.preventDefault(); onClose(node.dataset.tabKey); }
    });

    rail.addEventListener('keydown', (event) => {
      const label = event.target.closest('.tab-label');
      if (!label) return;
      const node = label.parentElement, labels = [...rail.querySelectorAll('.tab-label')], index = labels.indexOf(label);
      if (event.altKey && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
        event.preventDefault();
        const sibling = event.key === 'ArrowLeft' ? node.previousElementSibling : node.nextElementSibling;
        if (!sibling) return;
        rail.insertBefore(node, event.key === 'ArrowLeft' ? sibling : sibling.nextElementSibling);
        label.focus();
        onReorder(order());
      } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault();
        labels[(index + (event.key === 'ArrowRight' ? 1 : -1) + labels.length) % labels.length]?.focus();
      } else if (event.key === 'Delete') {
        event.preventDefault();
        onClose(node.dataset.tabKey);
      }
    });

    /* Pointer reorder: a carried copy follows the pointer; siblings slide to make room. */
    rail.addEventListener('pointerdown', (event) => {
      const label = event.target.closest('.tab-label');
      if (!label || event.button !== 0) return;
      const node = label.parentElement;
      drag = { node, startX: event.clientX, moved: false, pointerId: event.pointerId };
      label.setPointerCapture(event.pointerId);
    });
    rail.addEventListener('pointermove', (event) => {
      if (!drag || event.pointerId !== drag.pointerId) return;
      const dx = event.clientX - drag.startX;
      if (!drag.moved) {
        if (Math.abs(dx) < 6) return;
        drag.moved = true;
        const rect = drag.node.getBoundingClientRect();
        drag.offset = drag.startX - rect.left;
        drag.carry = drag.node.cloneNode(true);
        drag.carry.classList.add('tab-carry');
        Object.assign(drag.carry.style, { top: `${rect.top}px`, width: `${rect.width}px`, height: `${rect.height}px` });
        document.body.append(drag.carry);
        drag.node.classList.add('tab-lifted');
        document.body.classList.add('dragging-tabs');
      }
      drag.carry.style.left = `${event.clientX - drag.offset}px`;
      const siblings = [...rail.children].filter((child) => child !== drag.node);
      const target = siblings.find((child) => { const r = child.getBoundingClientRect(); return event.clientX < r.left + r.width / 2; }) || null;
      if (target !== drag.node.nextElementSibling) Crm.motion.layout(siblings, () => rail.insertBefore(drag.node, target));
    });
    const endDrag = () => {
      if (!drag || drag.done) return;
      const finished = drag;
      finished.done = true;
      if (finished.moved) {
        finished.carry.remove();
        finished.node.classList.remove('tab-lifted');
        document.body.classList.remove('dragging-tabs');
        onReorder(order());
        setTimeout(() => { if (drag === finished) drag = null; }, 0);
      } else drag = null;
    };
    rail.addEventListener('pointerup', endDrag);
    rail.addEventListener('pointercancel', endDrag);
    rail.addEventListener('lostpointercapture', endDrag);

    return { sync, order, overflowing, focusCurrent: () => rail.querySelector('.record-tab.current .tab-label')?.focus() };
  }

  Crm.tabs = { create };
})();
