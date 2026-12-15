// Serializes the current page into two line-oriented texts:
// - dom: elements, attributes, live form state and text, one node per line;
// - styles: per rendered element, its box and a hash of every computed property
//   (and of ::before/::after when they render), so a stylesheet split that changes
//   the cascade shows up on the exact element even when pixels look alike.
(() => {
  // After a partial relayout (content changed, size did not) Chrome reports stale used values: once the task center's
  // poll rewrites its badge, the header's `margin-left: auto` reads 0px with the box unchanged, until something lays
  // the header out again. Lay the whole page out afresh first: an adopted sheet (no DOM mutation) briefly sets the
  // inherited tab-size to 8.001, which Chrome lays every element out again for while moving nothing visible (an unused
  // custom property is not enough once a skeleton is shown).
  const relayout = new CSSStyleSheet();
  relayout.replaceSync(':root{tab-size:8.001}');
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, relayout];
  void document.documentElement.offsetWidth;
  document.adoptedStyleSheets = document.adoptedStyleSheets.filter(sheet => sheet !== relayout);
  void document.documentElement.offsetWidth;
  const SKIP_CONTENT = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE']);
  // Each scenario's preview listens on its own port: absolute URLs must not depend on it.
  const ORIGIN = location.origin;
  const norm = value => String(value).split(ORIGIN).join('http://preview.local');
  const NO_BOX = new Set(['head', 'script', 'link', 'style', 'meta', 'title', 'base', 'noscript', 'template']);
  const hash = text => {
    let value = 0x811c9dc5;
    for (let index = 0; index < text.length; index += 1) {
      value ^= text.charCodeAt(index);
      value = Math.imul(value, 0x01000193);
    }
    return (value >>> 0).toString(16).padStart(8, '0');
  };
  // Sorted: Chrome lists custom properties (--name) in an order that changes between runs.
  const styleHash = style => hash(Array.from(style).sort()
    .map(name => name + ':' + norm(style.getPropertyValue(name)) + ';').join(''));
  const clean = value => norm(value).replace(/\s+/g, ' ').trim();
  const label = element => {
    let text = element.localName;
    if (element.id) text += '#' + element.id;
    if (typeof element.className === 'string' && element.className.trim()) text += '.' + element.className.trim().split(/\s+/).join('.');
    return text;
  };
  const dom = [];
  const styles = [];
  const visit = (node, depth, view) => {
    const indent = '  '.repeat(depth);
    if (node.nodeType === Node.TEXT_NODE) {
      const text = clean(node.data);
      if (text) dom.push(indent + JSON.stringify(text));
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const element = node;
    if (element.hasAttribute('data-golden-ignore')) return;
    const attributes = [...element.attributes].map(attribute => ` ${attribute.name}=${JSON.stringify(norm(attribute.value))}`).join('');
    let state = '';
    if (element.matches('input,textarea,select')) {
      if (element.type === 'checkbox' || element.type === 'radio') state += element.checked ? ' :checked' : '';
      else if (element.type !== 'file') state += ' :value=' + JSON.stringify(norm(element.value));
      if (element.disabled) state += ' :disabled';
    }
    if (element.localName === 'option' && element.selected) state += ' :selected';
    if (element.localName === 'dialog' && element.open) state += ' :open';
    if (element === element.ownerDocument.activeElement && element !== element.ownerDocument.body) state += ' :focus';
    if (element.scrollTop) state += ' :scrollTop=' + Math.round(element.scrollTop);
    dom.push(`${indent}<${element.localName}${attributes}>${state}`);

    const style = view.getComputedStyle(element);
    const rects = element.getClientRects();
    if (NO_BOX.has(element.localName)) {
      // Asset and metadata tags have no box; capture.py compares them separately.
    } else if (!rects.length || style.display === 'none') {
      styles.push(`${indent}${label(element)} [not rendered]`);
    } else {
      const box = element.getBoundingClientRect();
      let line = `${indent}${label(element)} ${Math.round(box.x)},${Math.round(box.y)},${Math.round(box.width)}x${Math.round(box.height)} ${styleHash(style)}`;
      for (const pseudo of ['::before', '::after']) {
        const pseudoStyle = view.getComputedStyle(element, pseudo);
        const content = pseudoStyle.getPropertyValue('content');
        if (content && content !== 'none' && content !== 'normal') line += ` ${pseudo}=${styleHash(pseudoStyle)}`;
      }
      styles.push(line);
    }
    if (SKIP_CONTENT.has(element.tagName)) {
      if (element.textContent.trim()) dom.push(`${indent}  #content ${hash(norm(element.textContent))}`);
      return;
    }
    if (element.shadowRoot) {
      dom.push(`${indent}  #shadow-root`);
      for (const child of element.shadowRoot.childNodes) visit(child, depth + 2, view);
    }
    if (element.localName === 'iframe') {
      let inner = null;
      try { inner = element.contentDocument; } catch {}
      if (inner && inner.documentElement) {
        dom.push(`${indent}  #document`);
        visit(inner.documentElement, depth + 2, inner.defaultView);
      }
      return;
    }
    for (const child of element.childNodes) visit(child, depth + 1, view);
  };
  visit(document.documentElement, 0, window);
  // These ids come from a module counter bumped on every mount (`'lead-choice-' + (++serial)`),
  // so they depend on how many times a control remounted while data arrived. Renumber each
  // prefix in document order: id/aria-controls links stay checked, the mount count does not.
  // Add a prefix here when a new module numbers its ids the same way.
  const COUNTED = ['lead-choice', 'workspace-block', 'prototype-filter', 'next-comment', 'channels', 'crm-media-title',
    'provider-edit', 'staff-phone', 'crm-confirm-title', 'crm-confirm-note', 'contact-phone-error', 'crm-table-export',
    'crm-table-export-menu', 'applicability', 'provider-menu', 'provider-person', 'crm-rich-more', 'crm-rich-option',
    'crm-table-menu', 'crm-table-search'];
  const counted = new RegExp('\\b(' + COUNTED.sort((a, b) => b.length - a.length).join('|') + ')-(\\d+)\\b', 'g');
  const autoIds = new Map();
  const perPrefix = new Map();
  const renumber = text => text.replace(counted, (id, prefix) => {
    if (!autoIds.has(id)) {
      perPrefix.set(prefix, (perPrefix.get(prefix) || 0) + 1);
      autoIds.set(id, prefix + '-#' + perPrefix.get(prefix));
    }
    return autoIds.get(id);
  });
  return {dom: renumber(dom.join('\n') + '\n'), styles: renumber(styles.join('\n') + '\n'), title: document.title, url: location.pathname + location.search};
})()
