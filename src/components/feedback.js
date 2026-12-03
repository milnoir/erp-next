/* Feedback primitives: toast, confirmation and form dialogs, copy acknowledgement, skeletons, empty states. */
(() => {
  'use strict';
  const Crm = (window.Crm = window.Crm || {});
  const { esc, icon } = Crm.dom;
  const t = (...args) => Crm.i18n.t(...args);

  /* Toast: announce confirmed outcomes only (never before the server answered). */
  let toastNode, toastTimer;
  function toast(message, { tone = 'info', duration = 3200 } = {}) {
    if (!toastNode) {
      toastNode = document.createElement('div');
      toastNode.className = 'toast';
      toastNode.setAttribute('role', 'status');
      toastNode.setAttribute('aria-live', 'polite');
      document.body.append(toastNode);
    }
    clearTimeout(toastTimer);
    toastNode.textContent = message;
    toastNode.classList.toggle('error', tone === 'error');
    toastNode.setAttribute('role', tone === 'error' ? 'alert' : 'status');
    requestAnimationFrame(() => toastNode.classList.add('visible'));
    toastTimer = setTimeout(() => toastNode.classList.remove('visible'), duration);
  }

  /* Dialogs use the native <dialog>: focus trap, Escape and backdrop come from the browser. */
  function openDialog({ title, body = '', actions, onSubmit, wide = false }) {
    return new Promise((resolve) => {
      const dialog = document.createElement('dialog');
      dialog.className = 'crm-dialog';
      if (wide) dialog.style.width = 'min(640px, calc(100% - 32px))';
      dialog.setAttribute('aria-labelledby', 'crm-dialog-title');
      dialog.innerHTML = `<form method="dialog" novalidate>
        <div class="dialog-header"><h2 id="crm-dialog-title">${esc(title)}</h2>
          <button class="icon-button" value="cancel" formnovalidate aria-label="${esc(t('confirm.cancel'))}">${icon('xmark')}</button></div>
        ${body}
        <div class="dialog-actions">${actions}</div></form>`;
      document.body.append(dialog);
      const form = dialog.querySelector('form');
      let settled = false;
      const finish = (value) => {
        if (settled) return; settled = true;
        dialog.close(); setTimeout(() => dialog.remove(), 220); resolve(value);
      };
      form.addEventListener('submit', async (event) => {
        const submitter = event.submitter;
        if (!submitter || submitter.value === 'cancel') return finish(null);
        if (!onSubmit) return finish(submitter.value);
        event.preventDefault();
        submitter.setAttribute('aria-busy', 'true');
        try {
          const result = await onSubmit(form, submitter.value);
          if (result !== false) finish(result ?? submitter.value);
        } finally { submitter.removeAttribute('aria-busy'); }
      });
      dialog.addEventListener('close', () => finish(null));
      dialog.showModal();
      (dialog.querySelector('[autofocus]') || dialog.querySelector('.dialog-actions .button:last-child'))?.focus();
    });
  }

  /** Resolves true only when the user explicitly confirms. */
  async function confirm({ title, body = '', confirmLabel, cancelLabel, tone = 'primary' }) {
    const result = await openDialog({
      title,
      body: body ? `<p class="dialog-copy">${body}</p>` : '',
      actions: `<button class="button" value="cancel" formnovalidate>${esc(cancelLabel || t('confirm.cancel'))}</button>
        <button class="button ${tone === 'danger' ? 'danger' : 'primary'}" value="confirm">${esc(confirmLabel || t('record.yes'))}</button>`,
    });
    return result === 'confirm';
  }

  /* Copy feedback: the check appears only after the clipboard write succeeded. */
  const copied = new WeakMap();
  async function copy(button, text) {
    try { await navigator.clipboard.writeText(text); } catch { toast(t('error.unknown'), { tone: 'error' }); return false; }
    if (!button?.isConnected) return true;
    const node = button.querySelector('i');
    if (!node) return true;
    const previous = copied.get(button);
    const original = previous?.original || { className: node.className, label: button.getAttribute('aria-label') };
    clearTimeout(previous?.timer);
    node.className = 'fa-solid fa-check';
    button.setAttribute('aria-label', t('record.copied'));
    Crm.motion.animate(node, [{ transform: 'scale(.5) rotate(-20deg)', opacity: .3 }, { transform: 'scale(1.12)', offset: .7 }, { transform: 'none', opacity: 1 }], { duration: 180 });
    const timer = setTimeout(() => {
      node.className = original.className;
      if (original.label === null) button.removeAttribute('aria-label'); else button.setAttribute('aria-label', original.label);
      copied.delete(button);
    }, 1400);
    copied.set(button, { original, timer });
    return true;
  }

  /* Loading shapes mirror the component they replace. */
  const bar = (width = '100%', className = '') => `<span class="skeleton-bar ${className}" style="width:${width}"></span>`;
  const field = () => `<div class="skeleton-field">${bar('35%')}${bar('100%', 'skeleton-control')}</div>`;
  const skeleton = {
    bar, field,
    rows: (count = 8) => Array.from({ length: count }, (_, i) => `<li class="skeleton-row" aria-hidden="true">${bar(`${55 + (i * 17) % 35}%`)}${bar(`${30 + (i * 11) % 30}%`)}${bar('70%')}</li>`).join(''),
    record: () => `<div aria-busy="true" aria-label="${esc(t('record.loading'))}">
      <div class="skeleton-card identity-card"><div class="skeleton-line"><span class="skeleton-bar skeleton-circle"></span><div class="skeleton-stack">${bar('45%')}${bar('25%')}</div>${bar('90px', 'skeleton-control')}</div></div>
      <div class="section-grid">${[1, 2].map(() => `<div class="skeleton-card">${bar('30%')}<div class="skeleton-grid">${field()}${field()}${field()}${field()}</div></div>`).join('')}</div></div>`,
  };

  /** Empty, no-match, error and unavailable states share one layout. */
  function emptyState({ glyph = 'inbox', title, text = '', action = '', tone = '' }) {
    return `<div class="empty-state ${tone}">${icon(glyph)}<strong>${esc(title)}</strong>${text ? `<p>${esc(text)}</p>` : ''}${action}</div>`;
  }

  Crm.feedback = { toast, confirm, openDialog, copy, skeleton, emptyState };
})();
