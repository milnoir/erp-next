/* Record workspace: identity card, schema-driven sections, per-tab drafts and the save boundary.
   Typing never re-renders the record: drafts live in the tab entry and only the save bar updates. */
(() => {
  'use strict';
  const Crm = (window.Crm = window.Crm || {});
  const { esc, icon, initials } = Crm.dom;
  const t = (...args) => Crm.i18n.t(...args);
  const L = (value) => Crm.i18n.label(value);
  const { skeleton, emptyState } = Crm.feedback;
  const EDITABLE = new Set(['text', 'email', 'tel', 'url', 'number', 'date', 'select', 'textarea', 'switch']);

  const fieldsOf = (module) => (module.sections || []).flatMap((section) => section.fields || []);
  const isEditable = (field, entry) => EDITABLE.has(field.type || 'text') && !field.readonly && !entry.data?.readonly && entry.module.provider.capabilities?.update !== false;
  const valueOf = (entry, key) => (key in entry.draft ? entry.draft[key] : entry.data?.[key]);
  const isDirty = (entry) => Object.keys(entry.draft).length > 0;

  /* Formatting for read-only values */
  const config = () => window.CrmConfig || {};
  function display(field, value, entry) {
    if (field.render) return field.render(entry.data, entry);
    if (value == null || value === '') return esc(t('record.empty'));
    if (field.type === 'money') return esc(formatMoney(value, field.currency));
    if (field.type === 'date') return esc(formatDate(value));
    if (field.type === 'switch') return esc(value ? t('record.yes') : t('record.no'));
    if (field.type === 'select') return esc(L(field.options?.find((option) => String(option.value) === String(value))?.label ?? value));
    if (field.type === 'relation') {
      return `<button type="button" class="table-link" data-related-module="${esc(field.module)}" data-related-id="${esc(value)}">${esc(entry.data?.[field.labelKey] ?? `#${value}`)} ${icon('arrow-up-right-from-square')}</button>`;
    }
    return esc(value);
  }
  function formatMoney(value, currency) {
    return new Intl.NumberFormat(Crm.i18n.locale, { style: 'currency', currency: currency || config().currency || 'EUR' }).format(Number(value));
  }
  function formatDate(value) {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? String(value) : new Intl.DateTimeFormat(Crm.i18n.locale, { dateStyle: 'medium' }).format(date);
  }

  /* Field markup. Native controls keep their form events, validation and phone keyboards. */
  function fieldMarkup(field, entry) {
    const id = `f-${entry.key.replace(/\W/g, '-')}-${field.key}`;
    const value = valueOf(entry, field.key);
    const error = entry.errors[field.key];
    const span = field.span === 2 ? 'span-2' : '';
    const labelText = `${esc(L(field.label))}${field.required ? ` <span class="required" aria-hidden="true">*</span>` : ''}`;
    const describedBy = [field.hint ? `${id}-hint` : '', error ? `${id}-error` : ''].filter(Boolean).join(' ');
    const extras = `${field.hint ? `<span class="field-hint" id="${id}-hint">${esc(L(field.hint))}</span>` : ''}${error ? `<span class="field-error" id="${id}-error">${esc(error)}</span>` : ''}`;
    const common = `id="${id}" data-field="${esc(field.key)}" ${field.required ? 'required aria-required="true"' : ''} ${error ? 'aria-invalid="true"' : ''} ${describedBy ? `aria-describedby="${describedBy}"` : ''}`;

    if (!isEditable(field, entry)) {
      return `<div class="field ${span}"><span class="label-row">${esc(L(field.label))}</span><span class="field-value">${display(field, value, entry)}</span></div>`;
    }
    if (field.type === 'switch') {
      return `<div class="field ${span}"><label class="switch-field" for="${id}"><span>${esc(L(field.label))}</span>
        <span class="switch-state">${esc(value ? t('record.yes') : t('record.no'))}</span>
        <input type="checkbox" class="crm-toggle" role="switch" ${common} ${value ? 'checked' : ''}></label>${extras}</div>`;
    }
    let control;
    if (field.type === 'select') {
      control = `<select ${common}>${field.required ? '' : '<option value=""></option>'}${field.options.map((option) => `<option value="${esc(option.value)}" ${String(option.value) === String(value ?? '') ? 'selected' : ''}>${esc(L(option.label))}</option>`).join('')}</select>`;
    } else if (field.type === 'textarea') {
      control = `<textarea ${common} rows="${field.rows || 3}" ${field.maxlength ? `maxlength="${field.maxlength}"` : ''}>${esc(value ?? '')}</textarea>`;
    } else {
      const type = field.type || 'text';
      const attrs = ['min', 'max', 'step', 'pattern', 'maxlength', 'placeholder', 'autocomplete', 'inputmode'].filter((name) => field[name] != null).map((name) => `${name}="${esc(L(field[name]))}"`).join(' ');
      control = `<input type="${esc(type)}" ${common} value="${esc(value ?? '')}" ${attrs}>`;
    }
    return `<div class="field ${span}" ${error ? 'data-invalid' : ''}><label class="label-row" for="${id}">${labelText}</label>${control}${extras}</div>`;
  }

  function sectionMarkup(section, entry) {
    const open = entry.collapsed?.[section.id] !== true;
    const body = section.render ? section.render(entry.data, entry) : `<div class="field-grid">${section.fields.map((field) => fieldMarkup(field, entry)).join('')}</div>`;
    return `<details class="card record-section accordion ${section.wide ? 'wide' : ''}" data-section="${esc(section.id)}" ${open ? 'open' : ''}>
      <summary><h3>${esc(L(section.title))}</h3></summary>${body}</details>`;
  }

  function identityMarkup(entry) {
    const { module, data } = entry;
    const identity = module.identity ? module.identity(data) : { title: module.title?.(data) ?? `#${data.id}`, subtitle: module.subtitle?.(data) };
    const actions = (module.actions || []).filter((action) => action.scope !== 'row' && (!action.visible || action.visible(data)));
    return `<section class="card identity-card" aria-labelledby="title-${esc(entry.key.replace(/\W/g, '-'))}">
      <div class="identity-top">
        <span class="avatar" aria-hidden="true">${esc(identity.initials || initials(identity.title))}</span>
        <div class="identity-title">
          <div class="identity-name"><h2 id="title-${esc(entry.key.replace(/\W/g, '-'))}">${esc(identity.title)}</h2>${(identity.badges || []).join('')}</div>
          ${identity.subtitle ? `<p class="subtitle">${esc(identity.subtitle)}</p>` : ''}
        </div>
        <div class="identity-actions">
          <button type="button" class="copy-id" data-action="copy-id" aria-label="${esc(t('record.copyId'))}">${icon('copy', 'regular')}<span class="record-id">#${esc(data.id)}</span></button>
          ${actions.length ? `<button type="button" class="icon-button" data-action="record-menu" aria-haspopup="menu" aria-expanded="false" aria-label="${esc(t('record.actions'))}">${icon('ellipsis')}</button>` : ''}
        </div>
      </div>
      ${identity.facts?.length ? `<dl class="facts">${identity.facts.map((fact) => `<div><dt>${esc(L(fact.label))}</dt><dd>${fact.html ?? esc(fact.value ?? t('record.empty'))}</dd></div>`).join('')}</dl>` : ''}
    </section>`;
  }

  function saveBarMarkup(entry) {
    const editable = fieldsOf(entry.module).some((field) => isEditable(field, entry));
    if (!editable) return '';
    const dirty = isDirty(entry);
    let state = dirty ? t('record.dirty') : t('record.clean'), tone = dirty ? 'dirty' : '';
    if (entry.saving) state = t('record.saving');
    if (entry.saveError) { state = t('record.saveFailed', { reason: entry.saveError }); tone = 'error'; }
    if (entry.conflict) { state = t('record.conflict'); tone = 'error'; }
    return `<div class="save-bar"><span class="save-state ${tone}" role="status" aria-live="polite">${esc(state)}</span>
      <div class="save-actions">
        ${entry.conflict ? `<button type="button" class="button" data-action="reload-record">${icon('rotate-right')}${esc(t('record.reload'))}</button>` : ''}
        <button type="button" class="button" data-action="cancel-record" ${dirty && !entry.saving ? '' : 'disabled'}>${esc(t('record.cancel'))}</button>
        <button type="button" class="button primary" data-action="save-record" ${dirty && !entry.saving && !entry.conflict ? '' : 'disabled'} ${entry.saving ? 'aria-busy="true"' : ''}>${icon('check')}${esc(t('record.save'))}</button>
      </div></div>`;
  }

  /** Full render of one entry. Called on load, save and tab switch; never while typing. */
  function render(host, entry) {
    if (!entry) {
      host.innerHTML = `<div class="workspace-empty">${emptyState({ glyph: 'folder-open', title: t('workspace.empty') })}</div>`;
      return;
    }
    if (entry.status === 'loading') { host.innerHTML = skeleton.record(); return; }
    if (entry.status === 'error') {
      host.innerHTML = `<div class="card">${emptyState({ glyph: 'triangle-exclamation', tone: 'error', title: t('record.error'), text: entry.error || '', action: `<button type="button" class="button" data-action="retry-record">${icon('rotate-right')}${esc(t('list.retry'))}</button>` })}</div>`;
      return;
    }
    const sections = entry.module.sections || [];
    host.innerHTML = `${entry.data.readonly ? `<div class="readonly-banner" role="note">${icon('lock')}<span>${esc(t('record.readonly'))}</span></div>` : ''}
      ${identityMarkup(entry)}
      <form class="section-grid" novalidate data-record-form>${sections.map((section) => sectionMarkup(section, entry)).join('')}</form>
      ${saveBarMarkup(entry)}`;
  }

  /** Update only the save bar and validation output after an input. */
  function refreshSaveBar(host, entry) {
    const current = host.querySelector('.save-bar');
    const markup = saveBarMarkup(entry);
    if (!current || !markup) return;
    const focused = document.activeElement?.dataset?.action;
    const template = document.createElement('template');
    template.innerHTML = markup.trim();
    current.replaceWith(template.content.firstElementChild);
    if (focused) host.querySelector(`.save-bar [data-action="${focused}"]:not(:disabled)`)?.focus();
  }

  /** Read a control into the draft. Unchanged values are removed so "dirty" means a real difference. */
  function readInput(entry, input) {
    const field = fieldsOf(entry.module).find((f) => f.key === input.dataset.field);
    if (!field) return;
    let value = input.type === 'checkbox' ? input.checked : input.value;
    if (field.type === 'number' && value !== '') value = Number(value);
    const original = entry.data[field.key];
    const same = (original ?? '') === (value ?? '') || (field.type === 'switch' && Boolean(original) === value);
    if (same) delete entry.draft[field.key]; else entry.draft[field.key] = value;
    if (entry.errors[field.key]) { delete entry.errors[field.key]; input.removeAttribute('aria-invalid'); input.closest('.field')?.removeAttribute('data-invalid'); input.closest('.field')?.querySelector('.field-error')?.remove(); }
    if (field.type === 'switch') { const state = input.closest('.switch-field')?.querySelector('.switch-state'); if (state) state.textContent = value ? t('record.yes') : t('record.no'); }
    entry.saveError = '';
  }

  /** Validate required, native constraints and module rules. Returns true when the draft can be sent. */
  function validate(host, entry) {
    entry.errors = {};
    const values = { ...entry.data, ...entry.draft };
    fieldsOf(entry.module).filter((field) => isEditable(field, entry)).forEach((field) => {
      const input = host.querySelector(`[data-field="${CSS.escape(field.key)}"]`);
      const value = values[field.key];
      let message = '';
      if (field.required && (value == null || value === '')) message = t('record.required');
      else if (input && !input.checkValidity()) message = input.validationMessage;
      else if (field.validate) message = field.validate(value, values) || '';
      if (message) entry.errors[field.key] = message;
    });
    return Object.keys(entry.errors).length === 0;
  }

  const patchOf = (entry) => {
    const editable = new Set(fieldsOf(entry.module).filter((field) => isEditable(field, entry)).map((field) => field.key));
    return Object.fromEntries(Object.entries(entry.draft).filter(([key]) => editable.has(key)));
  };

  Crm.record = { render, fieldMarkup, refreshSaveBar, readInput, validate, patchOf, isDirty, formatMoney, formatDate, fieldsOf, isEditable };
})();
