(function () {
  'use strict';
  if (window.TriplanConfirm) return;
  const {t}=window.CrmNextI18n;
  let active = null;
  let serial = 0;
  const approvedClicks = new WeakSet();

  function openDialog(dialog, options = {}) {
    if (active && !active.isConnected) active = null;
    if (active) return false;
    active = dialog;
    const origin = options.opener || document.activeElement;
    const opener = origin?.closest('.crm-record-secondary-actions')?.querySelector(':scope > button') || origin;
    document.querySelectorAll('[popover]').forEach(el => { try { el.hidePopover(); } catch (_) {} });
    dialog.classList.add('crm-confirm');
    const title = dialog.querySelector('h2,h3,h4,h5');
    if (title) { title.id ||= 'crm-confirm-title-' + (++serial); dialog.setAttribute('aria-labelledby', title.id); }
    const buttons = Array.from(dialog.querySelectorAll('button'));
    const cancel = buttons.find(button => Object.keys(button.dataset).some(key => /cancel|confirmNo/i.test(key))) || buttons[0];
    const accept = buttons.find(button => Object.keys(button.dataset).some(key => /confirm$|Send$|confirmYes/i.test(key)));
    if (accept) accept.classList.add('crm-confirm__accept');
    if (accept && /supprim|retirer/i.test(title?.textContent || '')) accept.classList.add('is-danger');
    if (cancel && accept && cancel.parentElement === accept.parentElement) {
      if (cancel.parentElement === dialog) { const actions = document.createElement('div'); dialog.append(actions); actions.append(cancel, accept); }
      cancel.parentElement.classList.add('crm-confirm__actions');
    }
    dialog.querySelector(':scope > p:not([role="status"])')?.classList.add('crm-confirm__note');
    const keydown = event => {
      if (event.key === 'Escape') { event.stopPropagation(); }
      if (event.key !== 'Tab') return;
      const fields = Array.from(dialog.querySelectorAll('button,input,select,textarea,a[href],[tabindex="0"]')).filter(el => !el.disabled && !el.hidden);
      const first = fields[0], last = fields[fields.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    };
    dialog.addEventListener('keydown', keydown);
    let cleaned = false;
    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      if (active === dialog) active = null;
      dialog.removeEventListener('keydown', keydown);
      if (!active && opener?.isConnected) opener.focus({ preventScroll: true });
    };
    dialog.__crmConfirmCleanup = cleanup;
    dialog.addEventListener('close', cleanup, { once: true });
    dialog.showModal();
    cancel?.focus({ preventScroll: true });
    return true;
  }

  function ask(value) {
    if (active && !active.isConnected) active = null;
    if (active) return Promise.resolve(false);
    const options = typeof value === 'string' ? { title: value } : { ...value };
    // Existing messages often contain a question followed by contextual warnings.
    if (typeof value === 'string') {
      const split = value.search(/\?\s|\n/);
      if (split >= 0) { const end = split + (value[split] === '?' ? 1 : 0); options.title = value.slice(0, end); options.note = value.slice(end).trim(); }
    }
    const dialog = document.createElement('dialog');
    dialog.className = 'crm-confirm';
    const title = document.createElement('h2'); title.textContent = options.title || t('Confirmez-vous cette action ?');
    dialog.append(title);
    const noteText = options.note || options.message;
    if (noteText) {
      const note = document.createElement('p'); note.className = 'crm-confirm__note'; note.textContent = noteText;
      note.id = 'crm-confirm-note-' + (++serial); dialog.setAttribute('aria-describedby', note.id); dialog.append(note);
    }
    if (options.content instanceof HTMLElement) { options.content.classList.add('crm-confirm__content'); dialog.append(options.content); }
    const actions = document.createElement('div'); actions.className = 'crm-confirm__actions';
    const no = document.createElement('button'); no.type = 'button'; no.dataset.confirmNo = ''; no.textContent = options.cancelLabel || t('Non');
    const choices = options.choices || [{value: true, label: options.confirmLabel || t('Oui'),
      danger: options.danger ?? /supprim|archiv|effacer|retirer|réinitialis/i.test(title.textContent)}];
    const buttons = choices.map(choice => {
      const button = document.createElement('button'); button.type = 'button'; button.textContent = choice.label;
      if (options.choices) button.dataset.confirmChoice = choice.value;
      else button.dataset.confirmYes = '';
      button.className = (options.choices ? '' : 'crm-confirm__accept') + (choice.danger ? ' is-danger' : '');
      return button;
    });
    if (options.choices) actions.classList.add('crm-confirm__actions--choices');
    actions.append(no, ...buttons); dialog.append(actions); document.body.append(dialog);
    return new Promise(resolve => {
      let settled = false;
      const update = () => { buttons.forEach(button => { button.disabled = options.canConfirm ? !options.canConfirm() : false; }); };
      const finish = approved => {
        if (settled || (approved && options.canConfirm && !options.canConfirm())) return;
        settled = true;
        dialog.close(); dialog.remove(); dialog.__crmConfirmCleanup?.();
        window.removeEventListener('pagehide', cancel);
        resolve(approved);
      };
      const cancel = () => finish(false);
      no.addEventListener('click', cancel);
      buttons.forEach((button, index) => button.addEventListener('click', () => { update(); finish(choices[index].value); }));
      dialog.addEventListener('change', update);
      dialog.addEventListener('cancel', event => { event.preventDefault(); event.stopPropagation(); cancel(); });
      dialog.addEventListener('keydown', event => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); cancel(); } });
      dialog.addEventListener('click', event => { if (event.target === dialog) { const rect = dialog.getBoundingClientRect(); if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) cancel(); } });
      dialog.addEventListener('close', cancel, { once: true });
      window.addEventListener('pagehide', cancel, { once: true });
      update();
      if (!openDialog(dialog, options)) cancel();
    });
  }

  // Intercept default actions synchronously, then replay only an approved click.
  document.addEventListener('click', async event => {
    const trigger = event.target.closest?.('[data-crm-confirm],[data-tp-confirm]');
    if (!trigger || trigger.disabled) return;
    if (approvedClicks.has(trigger)) { approvedClicks.delete(trigger); return; }
    event.preventDefault(); event.stopImmediatePropagation();
    if (await ask({ title: trigger.dataset.crmConfirm || trigger.dataset.tpConfirm, opener: trigger })) {
      if (!trigger.isConnected || trigger.disabled) return;
      approvedClicks.add(trigger); trigger.click(); approvedClicks.delete(trigger);
    }
  }, true);

  function confirmSubmit(form, options) {
    let approved = false;
    form.addEventListener('submit', async event => {
      if (approved) { approved = false; return; }
      event.preventDefault();
      const submitter = event.submitter;
      if (await ask(options)) {
        if (!form.isConnected) return;
        approved = true;
        try { form.requestSubmit(submitter || undefined); } finally { approved = false; }
      }
    });
  }
  window.TriplanConfirm = { ask, openDialog, confirmSubmit };
})();
