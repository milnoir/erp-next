/* Desktop cell editors share the edition workspace, but save only one field. */
window.TriplanEditionTableEditor = function ({ root, canEdit, allowMobile = false, getEdition, getPeople = () => [], getProviders = () => [], request: transport, getDrivers, createDriver, onSaved, onIdle, onPublishPlanning, skipConfirmations = () => false, onConfirmationsChange, notify: onNotice }) {
  const notify = (...args) => {
    try { onNotice?.(...args); } catch (failure) { console.error('Edition notice failed:', failure); }
  };
  const labels = { places: 'Objectif', price: 'Prix', advance: 'Avance', singleSupplement: 'Supplément single', notes: 'Remarques orga', team: 'Équipe', transport: 'Transport', hebergement: 'Hébergement', guide: 'Guide', status: 'Statut de vente' };
  const statusLabels = { available: 'En vente', unavailable: 'Hors vente', current: 'En cours', ended: 'Terminée', draft: 'Brouillon', trash: 'Corbeille' };
  const money = new Intl.NumberFormat('fr-MA', { maximumFractionDigits: 2 });
  const esc = value => String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));
  const text = value => value === '' || value == null ? '—' : esc(value);
  const editable = edition => edition && (typeof canEdit === 'function' ? canEdit(edition) : canEdit) && edition.canEdit === true && edition.statusCategory !== 'trash';
  const listeners = new AbortController();
  const listen = (node, type, callback) => node.addEventListener(type, callback, {signal:listeners.signal});
  const attr = (id, field) => `data-edition-cell="${esc(field)}" data-edition-id="${Number(id)}" data-admin-row-click-ignore`;
  const icon = (name, label, attributes = '') => `<button type="button" class="crm-edition-cell__icon" aria-label="${esc(label)}" title="${esc(label)}" ${attributes}><i class="fa-solid fa-${name}" aria-hidden="true"></i></button>`;
  let active = null;
  let sequence = 0;
  let loading = false;
  let openingCell = null;
  const cache = new Map();
  const pending = new Map();
  const failures = new Map();
  const roles = () => window.TriplanProviderLinkControls?.teamRoles() || window.triplanEditionTeamRoles || {accompagnateur:{role:'accompagnateur',enabled:true,label:'Accompagnateur',shortLabel:'Accomp.',color:'#16803d'},accompagnateurReperage:{role:'accompagnateur',enabled:true,label:'Repérage',shortLabel:'Repérage',color:'#2563eb'},contentCreators:{role:'content_creator',enabled:true,label:'Créateur de contenu',shortLabel:'Contenu',color:'#7c3aed'}};
  const roleStyle = config => /^#[0-9a-f]{6}$/i.test(config?.color || '') ? `--team-role-color:${config.color}` : '';
  const resourceKeys = { transport: 'transports', hebergement: 'hebergements', guide: 'guides' };
  const keyOf = (id, field) => `${id}:${field}`;
  let queue = Promise.resolve();
  let preloadTask = null;
  let generation = 0;
  let visibleIds = [];
  let tableIds = [];
  let preloadAgain = false;
  let cachedAt = 0;

  // Optimistic values are an overlay, never a replacement of the canonical cache.
  function project(edition) {
    let next = { ...edition, ...Object.fromEntries(Object.keys(roles()).map(role=>[role,edition[role] || edition.teamAssignments?.[role] || []])) };
    pending.forEach(job => {
      if (!job.ids.includes(Number(edition.id))) return;
      const { input, context } = job;
      const field = context.field;
      if (field === 'team') {
        Object.keys(roles()).forEach(role => {
          if (input.action === 'remove' && role !== input.role) return;
          next[role] = (next[role] || []).filter(id => Number(id) !== input.user);
          if (input.action === 'add' && Number(edition.id) === context.id && role === input.role) next[role].push(input.user);
        });
      } else if (resourceKeys[field]) {
        const rows = (next[resourceKeys[field]] || []).map(row => ({ ...row }));
        const values = { ...(field !== 'guide' ? { capacity: Number(input.capacity) } : {}), cost: input.cost === '' ? '' : Number(input.cost), status: input.status || 'Non traité', organizerNote: input.organizerNote ?? '', teamIds:input.teamIds||[], ...(field === 'transport' ? { driverId: Number(input.driverId)||0, shareDriver: input.shareDriver === true, ...('paid' in input ? { paid: input.paid === '' ? '' : Number(input.paid) } : {}), balance: null } : {}), ...(field === 'hebergement' ? { dispatchingSent: input.dispatchingSent === true } : {}) };
        if (input.action === 'add') rows.push({ ID: input.provider, ...values, perPerson: input.perPerson ?? (field === 'hebergement') });
        else if (input.action === 'remove') rows.splice(input.index, 1);
        else if (rows[input.index]) Object.assign(rows[input.index], values);
        next[resourceKeys[field]] = rows;
      } else if (field === 'status') {
        next.status = input.value === 'unavailable' ? '' : input.value;
        next.statusCategory = input.value; next.statusLabel = statusLabels[input.value];
      } else {
        next[{ advance: 'advanceOverride' }[field] || field] = input.value;
        if (field === 'price') next.differentPrice = input.value !== '';
      }
    });
    return next;
  }

  function decorate(html, edition, field) {
    const busy = [...pending.values()].some(job => job.context.field === field && job.ids.includes(Number(edition.id)));
    if (busy) return html.replace('data-edition-cell=', 'aria-busy="true" data-edition-cell=').replaceAll('<button ', '<button disabled ').replaceAll('<input ', '<input disabled ');
    const failure = failures.get(keyOf(edition.id, field));
    return failure ? html.replace(/<\/div>$/, `${icon('rotate-right', `Reprendre ${labels[field]} : ${failure.message}`, 'data-cell-retry')}</div>`) : html;
  }

  function repaint(ids = null, field = null) {
    const selector = ids ? ids.map(id => `[data-edition-id="${Number(id)}"]${field ? `[data-edition-cell="${field}"]` : '[data-edition-cell]'}`).join(',') : '[data-edition-cell]';
    root.querySelectorAll(selector).forEach(cell => {
      if (cell === openingCell) return;
      if (active?.host === cell.querySelector('form') || (active?.trigger && cell.contains(active.trigger))) return;
      const edition = getEdition(cell.dataset.editionId);
      if (!edition) return;
      const field = cell.dataset.editionCell;
      const html = field === 'team' ? team(edition,{showPlanning:!cell.hasAttribute('data-planning-in-header')}) : field === 'status' ? status(edition) : resourceKeys[field] ? resource(edition, field) : scalar(edition, field);
      // Parsing only the candidate preserves unchanged nodes, focus and scroll containers.
      const template = document.createElement('template'); template.innerHTML = html;
      if (!cell.isEqualNode(template.content.firstElementChild)) cell.replaceWith(template.content.firstElementChild);
    });
  }

  async function preload(ids = null, { force = false } = {}) {
    if (!canEdit || (!allowMobile && window.matchMedia('(max-width: 767px)').matches)) return;
    // The focused workspace can coexist with another table page. Keep its context
    // available without loading every record or replacing an open section editor.
    const workspaceIds=[...root.querySelectorAll('[data-edition-workspace]')].map(node=>Number(node.dataset.editionWorkspace));
    if(ids!==null)tableIds=ids;
    visibleIds = [...new Set([...tableIds,...workspaceIds].map(Number).filter(id => id > 0 && editable(getEdition(id))))];
    if (force || Date.now() - cachedAt > 60000) { generation++; cache.clear(); cachedAt = Date.now(); }
    if (preloadTask) { preloadAgain = true; return preloadTask; }
    const epoch = generation;
    const missing = visibleIds.filter(id => !cache.has(keyOf(id, 'team')));
    preloadTask = (async () => {
      for (let offset = 0; offset < missing.length; offset += 12) {
        if (epoch !== generation) break;
        try {
          const result = await request(0, '', 'preload', { ids: missing.slice(offset, offset + 12) });
          if (epoch === generation) (result.contexts || []).forEach(context => cache.set(keyOf(context.id, context.field), context));
        } catch (_) { /* On-demand reads remain available if a background read fails. */ }
      }
    })();
    await preloadTask;
    preloadTask = null;
    // Bound memory to the displayed page; late responses never replace post-save data.
    cache.forEach((context, key) => { if (!visibleIds.includes(Number(context.id))) cache.delete(key); });
    repaint();
    if (preloadAgain) { preloadAgain = false; return preload(); }
  }

  function scalar(edition, field) {
    edition = project(edition);
    const value = { places: edition.places, price: edition.differentPrice ? edition.price : '', advance: edition.advanceOverride, singleSupplement: edition.singleSupplement, notes: edition.notes }[field];
    const inherited = { price: edition.destinationPrice, advance: edition.destinationAdvance, singleSupplement: edition.singleSupplementInherited?.amount }[field] ?? cache.get(keyOf(edition.id,field))?.inherited;
    const fallback = (value === '' || value == null) && inherited != null && inherited !== '';
    const display = field === 'notes' || field === 'places' ? text(value) : (fallback || (value !== '' && value != null) ? `${esc(money.format(Number(fallback ? inherited : value)))} <small>MAD</small>` : '—');
    return decorate(`<div class="crm-edition-cell ${field === 'notes' ? 'crm-edition-cell--notes' : ''}" ${attr(edition.id, field)}><span class="crm-edition-cell__value${fallback ? ' is-inherited' : ''}" ${fallback ? 'title="Valeur héritée de la destination"' : ''}>${display}</span>${editable(edition) ? icon('pen', `Modifier ${labels[field]}`, 'data-cell-edit') : ''}</div>`, edition, field);
  }

  function team(edition,{showPlanning=true}={}) {
    edition = project(edition);
    if (edition.teamPlanning?.visible === false) return '<span class="crm-team-planning-table-badge"><i class="fa-solid fa-lock" aria-hidden="true"></i>Planning en brouillon</span>';
    // Existing assignments may include members who are no longer eligible in
    // the add-member picker. Resource contexts still identify those saved IDs.
    const assignedPeople = Object.keys(resourceKeys).flatMap(field => cache.get(keyOf(edition.id, field))?.teamOptions || []);
    const people = new Map([...getPeople(), ...assignedPeople, ...(cache.get(keyOf(edition.id, 'team'))?.options || [])].map(person => [String(person.id), person.name]));
    // #1433: a member who became « pas libre » on a day of the trip stays on it with a warning until replaced.
    const availability = new Map((cache.get(keyOf(edition.id, 'team'))?.options || []).filter(person => person.availability?.state === 'pas_libre').map(person => [String(person.id), person]));
    const chips = Object.keys(roles()).flatMap(role => (edition[role] || []).map(id => {
      const name = edition.tableLabels?.people?.[id] || people.get(String(id)) || `Accompagnateur #${id}`;
      const shortName = Array.from(name).length > 15 ? Array.from(name).slice(0, 15).join('') + '...' : name;
      const notFree = availability.has(String(id)) ? `Pas libre le ${window.TriplanProviderLinkControls?.notFree?.(availability.get(String(id))) || 'voyage'}` : '';
      return `<span class="crm-edition-cell-tag crm-team-role-color ${role === 'accompagnateur' ? 'is-staff' : 'is-scout'}${edition.teamPlanning?.published === false ? ' is-planning-draft' : ''}${notFree ? ' is-not-free' : ''}" style="${roleStyle(roles()[role])}" title="${esc(name)} · ${esc(roles()[role].label)}${edition.teamPlanning?.published === false ? ' · Planning non publié' : ''}${notFree ? ` · ${esc(notFree)} : à remplacer` : ''}">${notFree ? `<i class="fa-solid fa-triangle-exclamation crm-edition-not-free" role="img" aria-label="${esc(notFree)}"></i>` : ''}<span>${esc(shortName)}</span>${editable(edition) ? icon('xmark', `Retirer ${name}`, `data-team-remove="${Number(id)}" data-role="${role}"`) : ''}</span>`;
    })).join('');
    const publish = showPlanning && editable(edition) && edition.teamPlanning?.canManage && edition.teamPlanning?.published === false && onPublishPlanning
      ? icon('paper-plane', 'Publier le planning à l’équipe', 'data-planning-publish') : '';
    return decorate(`<div class="crm-edition-cell crm-edition-cell--tags crm-edition-cell--team" ${attr(edition.id, 'team')} ${showPlanning?'':'data-planning-in-header'}><div class="crm-edition-cell__tags">${chips || '<span class="crm-edition-cell__empty">Aucune équipe</span>'}</div><div class="crm-edition-cell__team-actions">${editable(edition) ? icon('plus', 'Ajouter à l’équipe', 'data-cell-edit') : ''}${publish}</div></div>`, edition, 'team');
  }

  // #511: what is left to pay the transporteur, as the server computed it; shown once something was paid.
  function paidLabel(balance) {
    if (!balance || !(Number(balance.paid) > 0)) return '';
    if (balance.remaining == null) return `Payé ${money.format(Number(balance.paid))} MAD`;
    if (Number(balance.overpaid) > 0) return `Payé en trop ${money.format(Number(balance.overpaid))} MAD`;
    return Number(balance.remaining) > 0 ? `Reste ${money.format(Number(balance.remaining))} MAD` : 'Réglé';
  }
  function balanceSentence(balance, perPerson) {
    if (balance.remaining == null) return perPerson ? 'Coût par personne : reste à payer non calculé' : 'Reste à payer : coût à saisir';
    if (Number(balance.overpaid) > 0) return `Payé en trop : ${money.format(Number(balance.overpaid))} MAD`;
    return Number(balance.remaining) > 0 ? `Reste à payer : ${money.format(Number(balance.remaining))} MAD` : 'Déjà réglé';
  }

  function resource(edition, field) {
    edition = project(edition);
    const canEditResource = editable(edition) && edition.teamPlanning?.visible !== false;
    const key = { transport: 'transports', hebergement: 'hebergements', guide: 'guides' }[field];
    const providers = new Map([...getProviders(field), ...(cache.get(keyOf(edition.id, field))?.options || [])].map(provider => [String(provider.id), provider.name]));
    const chips = (edition[key] || []).map((row, index) => {
      const name = edition.tableLabels?.providers?.[row.ID] || providers.get(String(row.ID)) || `Prestataire #${row.ID}`;
      const status = ({ Traite: 'Traité', 'Non traite': 'Non traité' })[row.status] || row.status || 'Non traité';
      const tone = status === 'Traité' ? 'is-treated' : status === 'En cours' ? 'is-pending' : 'is-untreated';
      const details = `${field === 'guide' ? '' : `${row.capacity === '' || row.capacity == null ? '—' : row.capacity} pl. · `}${row.cost === '' || row.cost == null ? '—' : money.format(Number(row.cost))} ${(row.perPerson ?? (field === 'hebergement')) ? 'MAD/pers.' : 'MAD'}${field === 'transport' && paidLabel(row.balance) ? ` · ${paidLabel(row.balance)}` : ''}`;
      const badges = `${row.organizerNote?.trim() ? `<span class="crm-edition-link-badge is-note" title="Note organisateur : ${esc(row.organizerNote)}" aria-label="Note organisateur : ${esc(row.organizerNote)}"><i class="fa-solid fa-note-sticky" aria-hidden="true"></i></span>` : ''}${field === 'transport' && !row.driverId ? '<span class="crm-edition-link-badge is-driver-missing" title="Chauffeur non affecté" aria-label="Chauffeur non affecté"><i class="fa-solid fa-user-xmark" aria-hidden="true"></i></span>' : ''}${field === 'hebergement' && !row.dispatchingSent ? '<span class="crm-edition-link-badge is-dispatch-missing" title="Dispatching : Not sent" aria-label="Dispatching : Not sent"><i class="fa-solid fa-paper-plane" aria-hidden="true"></i></span>' : ''}`;
      return `<span class="crm-edition-resource-tag ${tone}" title="${esc(name)} · ${esc(status)} · ${esc(details)}"><button type="button" class="crm-edition-resource-tag__body" data-resource-edit="${index}" data-provider-id="${row.ID}" ${canEditResource ? '' : 'disabled'} aria-label="Modifier ${esc(name)} · ${esc(status)}"><strong><span class="crm-edition-resource-tag__name">${esc(name)}</span>${badges}</strong><span>${esc(details)}</span></button>${canEditResource ? icon('xmark', `Retirer le lien ${name}`, `data-resource-remove="${index}" data-provider-id="${row.ID}"`) : ''}</span>`;
    }).join('');
    return decorate(`<div class="crm-edition-cell crm-edition-cell--resources" ${attr(edition.id, field)}><div class="crm-edition-cell__tags">${chips || '<span class="crm-edition-cell__empty">Aucun prestataire</span>'}</div>${canEditResource ? icon('plus', `Ajouter ${labels[field].toLowerCase()}`, 'data-cell-edit') : ''}</div>`, edition, field);
  }

  function status(edition, field = 'status') {
    edition = project(edition);
    // Private YouVIP and Business trips (#512) are never on sale: show their type, not a sale switch.
    const privateKind = { youvip: 'YouVIP', business: 'Business' }[edition.kind];
    if (privateKind) return edition.trashed ? '' : `<span class="status-cell ${edition.kind}">${privateKind}</span>`;
    if (edition.saleStatus === null || edition.isPast || ['current','ended','canceled','trash'].includes(edition.statusCategory)) return '';
    const enabled = edition.statusCategory === 'available';
    const label = enabled ? 'En vente' : 'Hors vente';
    const lifecycle = field === 'status' && ['current', 'ended', 'draft'].includes(edition.statusCategory) ? statusLabels[edition.statusCategory] : '';
    return decorate(`<div class="crm-edition-cell crm-edition-cell--switch" ${attr(edition.id, field)}><label class="crm-edition-cell-status"><input type="checkbox" class="crm-toggle" role="switch" ${enabled?'checked':''} data-status="${enabled ? 'available' : 'unavailable'}" data-cell-edit ${editable(edition) ? '' : 'disabled'} aria-label="${esc(labels[field])} : ${esc(label)}"><span>${esc(label)}</span></label>${lifecycle ? `<small class="crm-edition-cell__lifecycle">${esc(lifecycle)}</small>` : ''}</div>`, edition, field);
  }

  async function request(id, field, operation = 'read', input = {}) {
    if(typeof transport !== 'function') throw new Error('Éditeur non raccordé. Rechargez la page.');
    return transport(Number(id), field, operation, input);
  }

  function close({ focus = true, force = false } = {}) {
    if (!active) { sequence++; loading = false; openingCell = null; queueMicrotask(() => { if (!active && !loading) onIdle?.(); }); return true; }
    if ((active.busy || active.confirming) && !force) return false;
    const previous = active;
    active = null;
    loading = false; openingCell = null;
    sequence++;
    previous.cleanup?.();
    queueMicrotask(() => { if (!active && !loading) onIdle?.(); });
    if (focus) {
      if (previous.trigger?.isConnected) previous.trigger.focus({ preventScroll: true });
      else previous.returnFocus?.();
    }
    return true;
  }

  async function confirm(options, required = false) {
    const current = active;
    if (!current || current.busy || current.confirming) return false;
    if (!required && skipConfirmations()) return true;
    current.confirming = true;
    try { return !!(await window.TriplanConfirm.ask(options)) && active === current; }
    finally { current.confirming = false; }
  }

  function error(message) {
    if (!active) return;
    active.error.textContent = message;
    active.error.hidden = false;
  }

  function save(input, context) {
    const current = active;
    if (!current || current.busy) return;
    current.busy = true;
    const key = keyOf(context.id, context.field);
    const job = { input, context, ids: [...new Set([Number(context.id), ...(input.editionIds || []).map(Number)])] };
    pending.set(key, job); failures.delete(key);
    close({ focus: false, force: true });
    repaint(job.ids, context.field);
    const cell = root.querySelector(`[data-edition-cell="${context.field}"][data-edition-id="${context.id}"]`);
    cell?.setAttribute('tabindex', '-1'); cell?.focus({ preventScroll: true });
    // Serialize writes, including staff moves, so canonical responses cannot arrive out of order.
    // Other cells remain editable and their optimistic overlays survive each response.
    queue = queue.catch(() => {}).then(async () => {
      try {
        const result = await request(context.id, context.field, 'save', { ...input, version: context.version });
        pending.delete(key);
        await onSaved(result.editions || []);
        notify('Édition enregistrée.', 'success');
      } catch (failure) {
        pending.delete(key);
        failures.set(key, { input, context, message: failure.message, error:failure });
        repaint(job.ids, context.field);
        notify(`${labels[context.field]} : ${failure.message} Votre saisie est conservée avec le bouton Reprendre.`, 'error');
        // A lost response can conceal a completed write. Re-read rather than blindly retrying it.
        for (const id of job.ids) {
          try {
            const fresh = await request(id, context.field, 'read', { reconcile: true });
            await onSaved(fresh.editions || []);
          } catch (_) { /* The retry affordance remains until connectivity returns. */ }
        }
      } finally {
        repaint(job.ids, context.field);
        void preload(null, { force: true });
      }
    });
    return queue;
  }

  function errorNode(host) {
    const message = document.createElement('p');
    message.className = 'crm-edition-cell-error'; message.setAttribute('role', 'alert'); message.hidden = true;
    host.append(message); return message;
  }

  function formEvents(form, context, read) {
    form.addEventListener('submit', event => { event.preventDefault(); if (form.reportValidity()) save(read(), context); });
    form.addEventListener('keydown', event => {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); }
      if (event.key === 'Enter' && event.target.matches('input:not([type=checkbox]):not([type=radio]):not([type=search]),textarea') && (event.target.tagName !== 'TEXTAREA' || event.ctrlKey || event.metaKey) && !event.isComposing) { event.preventDefault(); form.requestSubmit(); }
    });
    form.querySelector('[data-cell-cancel]')?.addEventListener('click', () => close());
  }

  function inline(cell, trigger, context) {
    const original = cell.innerHTML;
    const field = context.field;
    const form = document.createElement('form'); form.className = 'crm-edition-cell-form';
    const input = document.createElement(field === 'notes' ? 'textarea' : 'input');
    input.setAttribute('aria-label', labels[field]); input.className = 'crm-edition-cell-input';
    if (field === 'notes') { input.rows = 2; input.maxLength = 10000; }
    else { input.type = 'number'; input.min = '0'; input.max = '999999999'; input.step = ['places', 'advance'].includes(field) ? '1' : '0.01'; input.required = field === 'places'; input.inputMode = 'decimal'; }
    input.value = context.value ?? '';
    input.placeholder = context.inherited == null || context.inherited === '' ? '' : String(context.inherited);
    const actions = document.createElement('span'); actions.className = 'crm-edition-cell-form__actions';
    actions.innerHTML = '<button type="submit" class="crm-edition-cell__icon is-save" aria-label="Enregistrer" title="Enregistrer (Entrée)"><i class="fa-solid fa-check" aria-hidden="true"></i></button>' + icon('xmark', 'Annuler (Échap)', 'data-cell-cancel');
    form.append(input, actions);
    if (['price', 'advance', 'singleSupplement'].includes(field)) {
      const helper = document.createElement('small'); helper.className = 'crm-edition-cell-form__hint'; helper.textContent = 'Vide = valeur destination'; form.append(helper);
    }
    const message = errorNode(form);
    cell.replaceChildren(form);
    active = { trigger, host: form, error: message, cleanup: () => { if (cell.isConnected) cell.innerHTML = original; }, returnFocus: () => cell.querySelector('button')?.focus({ preventScroll: true }) };
    formEvents(form, context, () => ({ value: input.value }));
    input.focus(); input.select();
  }

  function surface(trigger, title, modal = false) {
    const host = document.createElement(modal ? 'dialog' : 'div');
    host.className = `crm-edition-cell-popup${modal ? ' is-dialog' : ''}`;
    if (!modal) { host.setAttribute('popover', 'manual'); host.setAttribute('role', 'dialog'); }
    host.setAttribute('aria-label', title);
    host.innerHTML = `<header><strong>${esc(title)}</strong>${icon('xmark', 'Fermer', 'data-popup-close')}</header><div class="crm-edition-cell-popup__content"></div>`;
    document.body.append(host);
    const content = host.querySelector('.crm-edition-cell-popup__content');
    const message = errorNode(host);
    const outside = event => { if (active?.host === host && !host.contains(event.target) && !trigger.contains(event.target)) close({ focus: false }); };
    const keydown = event => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); } };
    active = { trigger, host, error: message, cleanup: () => { document.removeEventListener('pointerdown', outside); host.removeEventListener('keydown', keydown); host.remove(); } };
    host.querySelector('[data-popup-close]').addEventListener('click', () => close());
    host.addEventListener('keydown', keydown);
    host.addEventListener('cancel', event => { event.preventDefault(); close(); });
    if (modal) host.showModal();
    else {
      host.showPopover?.();
      const rect = trigger.getBoundingClientRect();
      host.style.left = `${Math.max(8, Math.min(rect.left, window.innerWidth - 368))}px`;
      host.style.top = `${Math.max(8, Math.min(rect.bottom + 6, window.innerHeight - 360))}px`;
      document.addEventListener('pointerdown', outside);
    }
    return { host, content };
  }

  async function confirmSale(context, value) {
    if (value !== 'available' || context.value === 'available') return true;
    return confirm({ title: 'Mettre cette édition en vente ?', note: 'Elle sera proposée aux clients avec ses tarifs et places disponibles actuels.', confirmLabel: 'Mettre en vente', cancelLabel: 'Annuler' }, true);
  }

  async function toggleStatus(trigger, context, draft) {
    loading = false; openingCell = null;
    const cell = trigger.closest('[data-edition-cell]');
    const message = errorNode(cell);
    active = { trigger, host: cell, error: message, cleanup: () => message.remove() };
    const value = draft ? draft.input.value : context.value === 'available' ? 'unavailable' : 'available';
    if (context.field === 'status' && !(await confirmSale(context, value))) { close(); return; }
    save({ value, ...(context.field === 'status' ? { confirmed: true } : {}) }, context);
  }

  function searchBox(content, label) {
    const search = document.createElement('input'); search.type = 'search'; search.className = 'crm-edition-picker-search'; search.placeholder = label; search.setAttribute('aria-label', label);
    const list = document.createElement('div'); list.className = 'crm-edition-picker-list'; content.append(search, list);
    search.focus(); return { search, list };
  }

  const matches = (name, query) => String(name).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('fr').includes(query.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('fr'));

  function teamPicker(trigger, context) {
    const { content } = surface(trigger, 'Ajouter à l’équipe', true);
    const { search, list } = searchBox(content, 'Rechercher un accompagnateur');
    const render = () => {
      list.replaceChildren();
      const configs=context.roles || roles();
      const eligible=person=>Object.keys(configs).filter(key=>configs[key].enabled && (person.roles||['accompagnateur']).includes(configs[key].role));
      const people = context.options.filter(person => eligible(person).length && matches(person.name, search.value));
      // Kept in the server's order (#1433): free, no answer, already on another trip, not free last and greyed.
      people.forEach(person => {
        const selected = Object.values(context.value).some(ids => ids.includes(person.id));
        const links = window.TriplanProviderLinkControls, blocked = !!links?.blocked?.(person) && !selected;
        const experience = links?.experience?.(person, context) || '';
        const state = links?.availability?.(person, selected).join(' · ') || `<span class="${person.busy.length ? 'is-busy' : 'is-free'}">${selected ? 'Déjà dans l’équipe' : person.busy.length ? 'Indisponible · ' + person.busy.length + ' édition(s)' : 'Disponible'}</span>`;
        const row = document.createElement('div'); row.className = `crm-edition-picker-row${blocked ? ' is-blocked' : ''}`;
        row.innerHTML = `<div><strong>${esc(person.name)}</strong><small><span class="crm-edition-person-status">${person.status === 'freelance' ? 'Freelance' : 'Team'}</span> · ${state}${experience ? ' · ' + experience : ''}</small></div><div class="crm-edition-picker-row__actions"></div>`;
        eligible(person).forEach(role => {
          const button = document.createElement('button'); button.type = 'button'; button.className = `crm-edition-picker-add crm-team-role-color ${role === 'accompagnateur' ? 'is-staff' : 'is-scout'}`; button.style.cssText=roleStyle(configs[role]);
          button.innerHTML = `<i class="fa-solid fa-plus" aria-hidden="true"></i> ${esc(configs[role].shortLabel)}`;
          button.setAttribute('aria-label', `Ajouter ${person.name} en ${role === 'accompagnateur' ? 'accompagnement' : role === 'contentCreators' ? 'création de contenu' : 'repérage'}`);
          button.disabled = (context.value[role]||[]).includes(person.id) || blocked;
          if (blocked) button.title = `${person.name} n’est pas libre sur ce voyage`;
          button.addEventListener('click', async () => {
            if (person.busy.length && !(await confirm({ title: 'Déplacer cet accompagnateur ?', note: `${person.name} sera retiré de : ${person.busy.map(item => item.label).join(', ')}. Il sera affecté à cette édition.`, confirmLabel: 'Déplacer', cancelLabel: 'Annuler' }))) return;
            save({ action: 'add', user: person.id, role, confirmed: true, editionIds: person.busy.map(item => item.id) }, context);
          });
          row.lastElementChild.append(button);
        });
        list.append(row);
      });
      if (!people.length) list.textContent = 'Aucun accompagnateur Team ou Freelance trouvé.';
    };
    search.addEventListener('input', render); render();
  }

  function resourceFields(host, values, field, capacities = []) {
    host.innerHTML = `<div class="crm-edition-resource-fields">${field !== 'guide' ? `<label>Capacité<input name="capacity" type="number" min="0" max="999999999" step="1" required value="${esc(values.capacity ?? '')}" inputmode="numeric"></label>` : ''}<label>${(values.perPerson ?? (field === 'hebergement')) ? 'Coût / pers. (MAD)' : 'Coût (MAD)'}<input name="cost" type="number" min="0" max="999999999" step="0.01" value="${esc(values.cost ?? '')}" inputmode="decimal"></label>${field === 'transport' ? `<label>Déjà payé (MAD)<input name="paid" type="number" min="0" max="999999999" step="0.01" value="${esc(values.paid ?? '')}" inputmode="decimal"></label>${values.balance ? `<p class="crm-edition-transport-balance${Number(values.balance.overpaid) > 0 ? ' is-overpaid' : values.balance.remaining === 0 && Number(values.balance.paid) > 0 ? ' is-settled' : ''}" data-transport-balance aria-live="polite">${esc(balanceSentence(values.balance, values.perPerson === true))}</p>` : ''}` : ''}</div><select name="status" aria-label="Statut du prestataire">${['Non traité', 'En cours', 'Traité'].map(value => `<option ${value === values.status ? 'selected' : ''}>${value}</option>`).join('')}</select>`;
    const statusSelect = host.querySelector('[name=status]');
    const balance = host.querySelector('[data-transport-balance]');
    if (balance) {
      // The amount left is the server's: a changed cost or payment shows it is recomputed on save.
      const saved = balance.textContent, inputs = ['cost', 'paid'].map(name => host.querySelector(`[name=${name}]`)), initial = inputs.map(input => input.value);
      const changed = () => { const dirty = inputs.some((input, index) => input.value !== initial[index]); balance.textContent = dirty ? 'Reste recalculé à l’enregistrement' : saved; balance.classList.toggle('is-pending', dirty); };
      inputs.forEach(input => { input.addEventListener('input', changed); input.addEventListener('change', changed); });
    }
    if (field === 'transport') {
      const presets = document.createElement('div'); presets.className = 'crm-edition-capacity-presets'; presets.setAttribute('aria-label','Capacités de ce prestataire');
      presets.innerHTML = [...new Set(capacities)].sort((a,b)=>a-b).map(value => `<button type="button" data-capacity="${value}" aria-pressed="${Number(values.capacity) === value}">${value} places</button>`).join('') + '<button type="button" data-capacity-edit-new aria-label="Saisir une autre capacité"><i class="fa-solid fa-plus" aria-hidden="true"></i></button>';
      const capacityLabel=host.querySelector('[name=capacity]').closest('label'), column=document.createElement('div');
      column.className='crm-edition-capacity-field';capacityLabel.replaceWith(column);column.append(capacityLabel,presets);
      presets.querySelectorAll('[data-capacity]').forEach(button => button.addEventListener('click', () => {
        const input = host.querySelector('[name=capacity]'); input.value = button.dataset.capacity; input.dispatchEvent(new Event('change',{bubbles:true}));
        presets.querySelectorAll('[data-capacity]').forEach(n=>n.setAttribute('aria-pressed',String(n===button)));
      }));
      presets.querySelector('[data-capacity-edit-new]').addEventListener('click',()=>{const input=host.querySelector('[name=capacity]');input.focus();input.select();});
    }
    const toggle = field === 'hebergement' ? 'dispatchingSent' : null;
    if (toggle) {
      const extra = document.createElement('div'); extra.className = 'crm-edition-resource-extras';
      extra.innerHTML = `<label class="crm-edition-resource-driver"><span>Dispatching envoyé</span><input type="checkbox" name="${toggle}" class="crm-toggle" role="switch" aria-label="Dispatching envoyé" ${values[toggle] === true?'checked':''}></label>`;
      host.append(extra);
    }
    const note = document.createElement('label'); note.className = 'crm-edition-resource-note';
    note.innerHTML = `Note organisateur<textarea name="organizerNote" rows="3" maxlength="10000" placeholder="Informations utiles à l’organisation…">${esc(values.organizerNote ?? '')}</textarea>`;
    host.append(note);
    return () => ({...(field !== 'guide' ? {capacity:host.querySelector('[name=capacity]').value} : {}),cost:host.querySelector('[name=cost]').value,...(field === 'transport' ? {paid:host.querySelector('[name=paid]').value} : {}),status:statusSelect.value,organizerNote:host.querySelector('[name=organizerNote]').value,...(toggle ? {[toggle]:host.querySelector(`[name="${toggle}"]`).checked} : {})});
  }

  function resourcePicker(trigger, context, index = null, draft = null) {
    const row = index === null ? null : context.value[index];
    if (index !== null && !row) throw new Error('Ce lien a changé. Actualisez le tableau.');
    const { host, content } = surface(trigger, row ? row.name : `Ajouter ${labels[context.field].toLowerCase()}`, true);
    host.classList.add('crm-provider-wizard');
    const header = host.querySelector('header');
    const form = document.createElement('form'); form.className = 'crm-edition-resource-form';
    let selected = null, read, capacity = draft?.capacity ? Number(draft.capacity) : null, order = 'none', scoreOrder = 'none', showMissing = draft?.addCapacity === true;
    const transport = !row && context.field === 'transport';
    let showStep = () => {};
    let step = transport ? 1 : 2;
    function fields(provider) {
      selected = provider;
      let pricing = provider?.pricing;
      const values = {...(row || {capacity:capacity ?? provider.defaultCapacity ?? '',cost:provider.cost ?? '',perPerson:pricing?.perPerson ?? (context.field === 'hebergement')}),...(draft || {})};
      const providerInfo = provider || (context.options||[]).find(p=>Number(p.id)===Number(row.ID));
      const readFields = resourceFields(form, {...values,status:values.status||'Non traité'}, context.field, providerInfo?.capacities || []);
      header.querySelector('.crm-provider-status')?.remove();
      const status = window.TriplanProviderLinkControls?.status(form.querySelector('[name=status]'));
      if (status) header.insertBefore(status,header.querySelector('[data-popup-close]'));
      header.querySelector('strong').textContent = row?.name || providerInfo?.name || `Prestataire #${row?.ID}`;
      host.setAttribute('aria-label',header.querySelector('strong').textContent);
      const assignment=document.createElement('div');form.insertBefore(assignment,form.querySelector('.crm-edition-resource-note'));
      const readAssignment=window.TriplanProviderLinkControls?.mount(assignment,{providerId:row?.ID||provider?.id,type:context.field,teamOptions:context.teamOptions||[],providerCount:context.value.length+(row?0:1),values,loadDrivers:getDrivers,createDriver,
        onAddTeam: button => window.TriplanProviderLinkControls.linkTeam(button, {
          fieldOnly:true, load:()=>request(context.id,'team'),
          add:async(person,role,teamContext)=>{
            if(person.busy?.length && !(await confirm({title:'Déplacer cet accompagnateur ?',note:`${person.name} sera retiré de : ${person.busy.map(p=>p.label).join(', ')}.`,confirmLabel:'Déplacer',cancelLabel:'Annuler'},true))) return false;
            const result=await request(context.id,'team','save',{action:'add',user:person.id,role,confirmed:true,editionIds:(person.busy||[]).map(p=>p.id),version:teamContext.version});
            cache.clear();await onSaved(result.editions||[]);
            const fresh=await request(context.id,context.field);
            if(JSON.stringify(fresh.value)!==JSON.stringify(context.value)) throw new Error('Les prestataires ont changé pendant l’affectation. Fermez puis rouvrez ce lien.');
            context.version=fresh.version;context.teamOptions=fresh.teamOptions;
            return fresh.teamOptions;
          }
        })});
      read=()=>({...readFields(),...(readAssignment?.()||{})});
      const readDefaults=window.TriplanProviderLinkControls?.defaults({header,capacityInput:form.querySelector('[name=capacity]'),provider:providerInfo,type:context.field,values});
      const readBase=read;read=()=>{const extra=readDefaults?.()||{};const quote=context.field==='transport'?providerInfo?.capacityQuotes?.[form.querySelector('[name=capacity]')?.value]||provider?.pricing:providerInfo?.pricing;
        return {...readBase(),...extra,...(Object.keys(extra).length&&quote?{pricingVersion:quote.version}: {})};};
      if (transport) {
        form.querySelector('[name="capacity"]').readOnly = true;
        form.querySelector('.crm-edition-capacity-presets')?.remove();
      }
      {
        if (provider?.addCapacity) {
          const note = document.createElement('p'); note.className = 'crm-edition-capacity-note';
          note.textContent = `${capacity} places seront ajoutées aux capacités de ${provider.name} à l’enregistrement du lien.`;
          form.prepend(note);
        }
        const cost = form.querySelector('[name="cost"]');
        const controls = document.createElement('div'); controls.className = 'crm-edition-pricing-prefill';
        controls.innerHTML = '<label class="crm-price-update" hidden><input type="checkbox" name="updatePricing"><span>Mettre à jour le prix prérempli ?</span></label>';
        const costLabel = cost.closest('label'), column = document.createElement('div'); column.className = 'crm-edition-pricing-cost';
        costLabel.replaceWith(column); column.append(costLabel, controls);
        const choice = controls.querySelector('label'), check = controls.querySelector('input');
        const changed = () => {
          pricing = row ? (context.field === 'transport' ? providerInfo?.capacityQuotes?.[form.querySelector('[name=capacity]')?.value] : providerInfo?.pricing) : provider?.pricing;
          choice.hidden = !pricing || cost.value === '' || (pricing.amount !== '' && Number(cost.value) === Number(pricing.amount ?? provider?.cost));
          if (choice.hidden) check.checked = false;
        };
        form.querySelector('[name=capacity]')?.addEventListener('input',changed);
        form.querySelector('[name=capacity]')?.addEventListener('change',changed);
        changed();
        const baseRead=read; read=()=>({...baseRead(),...(row && check.checked && pricing ? {pricingVersion:pricing.version,updatePricing:true} : {})});
        cost.addEventListener('input', changed);
        if (draft) { cost.value = draft.cost ?? ''; changed(); check.checked = !choice.hidden && draft.updatePricing === true; }
      }
      const actions = document.createElement('div'); actions.className = 'crm-edition-resource-form__actions';
      actions.innerHTML = '<button type="button" data-cell-cancel>Annuler</button><button type="submit" class="is-primary">Enregistrer</button>'; form.append(actions);
      form.querySelector('[data-cell-cancel]').addEventListener('click', () => close());
      form.hidden = false; showStep(3);
    }
    if (row) { content.append(form); fields(null); }
    else {
      const navigation = document.createElement('nav'); navigation.className='crm-provider-steps'; navigation.setAttribute('aria-label','Étapes de création');
      navigation.innerHTML=(transport ? [[1,'Capacité'],[2,'Prestataire'],[3,'Détails']] : [[2,'Prestataire'],[3,'Détails']]).map(([number,label])=>`<button type="button" data-provider-step="${number}"><span>${transport ? number : number-1}</span>${label}</button>`).join('');
      content.append(navigation);
      const capacityBar = document.createElement('div'); capacityBar.className = 'crm-edition-capacity-choice';
      const capacities = [...new Set(context.options.flatMap(provider => provider.capacities || []))].sort((a,b) => a-b);
      if (transport && capacity && !capacities.includes(capacity)) capacities.push(capacity);
      if (transport) {
        capacityBar.innerHTML = `<strong>Combien de places faut-il ?</strong><div role="group" aria-label="Capacité du transport" data-capacity-choices></div><div class="crm-edition-capacity-custom" hidden><label>Nouvelle capacité<input type="number" min="1" max="999999" step="1" inputmode="numeric" data-new-capacity placeholder="Nombre de places"></label><button type="button" data-capacity-apply>Utiliser</button><button type="button" data-capacity-cancel aria-label="Annuler la nouvelle capacité"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button></div><p class="crm-edition-cell-error" data-capacity-error role="status" hidden></p>`;
        content.append(capacityBar);
      }
      const heading = document.createElement('div'); heading.className = 'crm-edition-provider-heading';
      heading.innerHTML = `<strong>Choisir le prestataire</strong><div class="crm-edition-provider-controls">${transport ? `<label class="crm-edition-capacity-filter"><input type="checkbox" class="crm-toggle" role="switch" data-include-missing-capacity ${showMissing ? 'checked' : ''}><span>Inclure sans cette capacité</span></label>` : ''}<button type="button" data-provider-price-order aria-label="Trier les prestataires par prix : sans tri"><i class="fa-solid fa-sort" aria-hidden="true"></i><span>Sans tri</span></button><button type="button" data-provider-score-order aria-label="Trier les prestataires par score : sans tri"><i class="fa-solid fa-sort" aria-hidden="true"></i><span>Score : sans tri</span></button></div>`;
      content.append(heading);
      const { search, list } = searchBox(content, 'Rechercher un prestataire');
      list.classList.add('crm-provider-list');
      showStep = next => {
        step=next;capacityBar.hidden=next!==1;heading.hidden=next!==2;search.hidden=next!==2;list.hidden=next!==2;form.hidden=next!==3;
        header.querySelector('.crm-provider-status')?.toggleAttribute('hidden',next!==3);
        header.querySelector('[data-provider-default-control]')?.toggleAttribute('hidden',next!==3);
        if(next!==3)header.querySelector('strong').textContent=transport&&capacity&&next===2?`Transport · ${capacity} places`:`Ajouter ${labels[context.field].toLowerCase()}`;
        else if(selected)header.querySelector('strong').textContent=selected.name;
        host.setAttribute('aria-label',header.querySelector('strong').textContent);
        navigation.querySelectorAll('button').forEach(button=>{const n=Number(button.dataset.providerStep);button.disabled=n>next&&(n===2?!capacity:!selected);button.setAttribute('aria-current',n===next?'step':'false');});
        (next===1?capacityBar.querySelector('button'):next===2?search:form.querySelector('[name=cost]'))?.focus();
      };
      navigation.querySelectorAll('button').forEach(button=>button.addEventListener('click',()=>showStep(Number(button.dataset.providerStep))));
      const available = () => context.options.flatMap(provider => {
        if (!transport) return [provider];
        const quote = provider.capacityQuotes?.[capacity];
        if (!capacity) return [];
        if ((provider.capacities || []).includes(capacity) && quote) return [{...provider, cost:quote.amount, pricing:quote}];
        if (!showMissing) return [];
        const addition = provider.capacityAddition;
        const amount = addition?.type === 'product' ? addition.prices?.[capacity] ?? '' : addition?.amount ?? '';
        return [{...provider, cost:amount, pricing:addition ? {...addition, amount, capacity} : null, addCapacity:true}];
      });
      const render = () => {
        list.replaceChildren();
        search.disabled = transport && !capacity;
        const providers = available().filter(provider => matches(provider.name, search.value));
        if (order !== 'none') providers.sort((a,b) => {
          const emptyA = a.cost === '' || a.cost == null, emptyB = b.cost === '' || b.cost == null;
          return emptyA !== emptyB ? (emptyA ? 1 : -1) : emptyA ? 0 : (Number(a.cost) - Number(b.cost)) * (order === 'asc' ? 1 : -1);
        });
        if(scoreOrder !== 'none') providers.sort((a,b)=>{const av=a.score?.value,bv=b.score?.value;return (av==null)!==(bv==null)?(av==null?1:-1):av==null?0:(av-bv)*(scoreOrder==='asc'?1:-1);});
        providers.forEach(provider => {
          const rowElement = document.createElement('div'); rowElement.className = 'crm-edition-picker-row';
          const unit = (provider.pricing?.perPerson ?? (context.field === 'hebergement')) ? 'MAD/pers.' : 'MAD';
          const price = provider.cost === '' || provider.cost == null ? 'NA' : `${money.format(Number(provider.cost))} ${unit}`;
          rowElement.classList.add('crm-provider-option');
          rowElement.innerHTML = `<div class="crm-provider-option__info"><strong>${esc(provider.name)}</strong><span class="crm-provider-option__price"${price === 'NA' ? ' title="Tarif non renseigné"' : ''}>${esc(price)}</span>${window.TriplanProviderLinkControls?.score(provider.score?.value) || ''}${context.field==='hebergement'?window.TriplanProviderLinkControls?.maximum(provider)||'':''}${provider.addCapacity ? `<small class="crm-edition-capacity-missing">${capacity} places à ajouter${!provider.canAddCapacity?' · accès prestataire requis':''}</small>` : ''}</div>`;
          const button = document.createElement('button'); button.type = 'button'; button.className = 'crm-edition-picker-add'; button.innerHTML = '<i class="fa-solid fa-chevron-right" aria-hidden="true"></i>';
          button.setAttribute('aria-label', `Choisir ${provider.name}`); button.setAttribute('aria-pressed', String(selected?.id === provider.id));
          button.disabled = provider.addCapacity && (!provider.canAddCapacity || !provider.pricing);
          button.addEventListener('click', async () => {
            const selectedCapacity = capacity;
            if (provider.addCapacity && !(await confirm({title:`Ajouter ${capacity} places à ce prestataire ?`,note:`${provider.name} ne propose pas encore cette capacité. Elle sera ajoutée à sa section Applicabilité lors de l’enregistrement du lien. Annuler le formulaire ne modifiera pas sa fiche.`,confirmLabel:'Confirmer et choisir',cancelLabel:'Annuler'}, true))) return;
            if (capacity !== selectedCapacity) return;
            if (selected?.id !== provider.id) { draft = null; fields(provider); }
            else showStep(3);
            render(); form.querySelector('[name="cost"]').focus();
          });
          rowElement.append(button); list.append(rowElement);
        });
        if (!providers.length) list.textContent = transport && !capacity ? 'Choisissez une capacité pour afficher les prestataires et leurs prix.' : transport && !showMissing ? 'Aucun prestataire trouvé. Activez « Inclure sans capacité » pour voir les autres prestataires applicables.' : transport ? 'Aucun prestataire applicable ne correspond à votre recherche.' : 'Aucun prestataire disponible pour ce type.';
      };
      const chooseCapacity = next => {
        capacityBar.querySelector('.crm-edition-capacity-custom').hidden = true;
        capacityBar.querySelector('[data-capacity-error]').hidden = true;
        capacityBar.querySelector('[data-new-capacity]').value = '';
        capacityBar.querySelector('[data-capacity-new]').setAttribute('aria-expanded','false');
        if (next === capacity) { showStep(2); return; }
        capacity = next; selected = null; read = null; draft = null; form.replaceChildren(); form.hidden = true;
        paintCapacities(); render(); showStep(2);
      };
      const paintCapacities = () => {
        if (!transport) return;
        const host = capacityBar.querySelector('[data-capacity-choices]');
        host.innerHTML = capacities.sort((a,b)=>a-b).map(n => `<button type="button" data-transport-capacity="${n}" aria-pressed="${n === capacity}">${n} <span>places</span></button>`).join('') + '<button type="button" data-capacity-new aria-label="Ajouter une capacité" aria-expanded="false"><i class="fa-solid fa-plus" aria-hidden="true"></i></button>';
        host.querySelectorAll('[data-transport-capacity]').forEach(button => button.addEventListener('click', () => chooseCapacity(Number(button.dataset.transportCapacity))));
        host.querySelector('[data-capacity-new]').addEventListener('click', event => {
          capacityBar.querySelector('.crm-edition-capacity-custom').hidden = false;
          event.currentTarget.setAttribute('aria-expanded','true'); capacityBar.querySelector('[data-new-capacity]').focus();
        });
      };
      if (transport) {
        paintCapacities();
        const custom = capacityBar.querySelector('.crm-edition-capacity-custom'), input = custom.querySelector('input'), message = capacityBar.querySelector('[data-capacity-error]');
        const cancelCapacity = () => { custom.hidden = true; input.value = ''; message.hidden = true; capacityBar.querySelector('[data-capacity-new]').setAttribute('aria-expanded','false'); capacityBar.querySelector('[data-capacity-new]').focus(); };
        const addCapacity = () => {
          if (!/^[1-9][0-9]{0,5}$/.test(input.value)) { message.textContent = 'Saisissez un nombre entier entre 1 et 999 999.'; message.hidden = false; input.focus(); return; }
          const next = Number(input.value);
          if (!capacities.includes(next)) { capacities.push(next); showMissing = true; heading.querySelector('[data-include-missing-capacity]').checked = true; }
          cancelCapacity(); chooseCapacity(next);
        };
        custom.querySelector('[data-capacity-apply]').addEventListener('click', addCapacity);
        custom.querySelector('[data-capacity-cancel]').addEventListener('click', cancelCapacity);
        input.addEventListener('keydown', event => { if (event.key === 'Enter' || event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); event.key === 'Enter' ? addCapacity() : cancelCapacity(); } });
        heading.querySelector('[data-include-missing-capacity]').addEventListener('change', event => { showMissing = event.target.checked; render(); });
      }
      heading.querySelector('[data-provider-price-order]').addEventListener('click', event => {
        order = {none:'asc',asc:'desc',desc:'none'}[order];
        if(order!=='none'){scoreOrder='none';const button=heading.querySelector('[data-provider-score-order]');button.querySelector('span').textContent='Score : sans tri';button.setAttribute('aria-label','Trier les prestataires par score : sans tri');}
        const label = {none:'Sans tri',asc:'Prix croissant',desc:'Prix décroissant'}[order];
        event.currentTarget.querySelector('span').textContent = label;
        event.currentTarget.querySelector('i').className = `fa-solid ${{none:'fa-sort',asc:'fa-arrow-up-short-wide',desc:'fa-arrow-down-wide-short'}[order]}`;
        event.currentTarget.setAttribute('aria-label',`Trier les prestataires par prix : ${label.toLocaleLowerCase('fr')}`); render();
      });
      heading.querySelector('[data-provider-score-order]').addEventListener('click',event=>{
        scoreOrder={none:'desc',desc:'asc',asc:'none'}[scoreOrder];
        if(scoreOrder!=='none'){order='none';const button=heading.querySelector('[data-provider-price-order]');button.querySelector('span').textContent='Sans tri';button.querySelector('i').className='fa-solid fa-sort';button.setAttribute('aria-label','Trier les prestataires par prix : sans tri');}
        const label={none:'Score : sans tri',desc:'Meilleurs scores',asc:'Scores croissants'}[scoreOrder];
        event.currentTarget.querySelector('span').textContent=label;event.currentTarget.setAttribute('aria-label','Trier les prestataires par score : '+label);render();
      });
      search.addEventListener('input', render); render(); content.append(form); form.hidden = true;
      showStep(transport && !capacity ? 1 : 2);
      if (draft) { const provider = available().find(option => option.id === draft.provider); if (provider) { fields(provider); render(); } }
    }
    formEvents(form, context, () => row ? { ...read(), action: 'update', index } : {
      ...read(), action: 'add', provider: selected.id, perPerson: selected.pricing?.perPerson ?? (context.field === 'hebergement'),
      ...(selected.pricing ? { pricingVersion: selected.pricing.version, updatePricing: form.querySelector('[name="updatePricing"]')?.checked === true, ...(selected.addCapacity ? {addCapacity:true} : {}) } : {})
    });
    if (row) form.querySelector('input').focus();
  }

  async function openEditor(event) {
    const trigger = event.target.closest('[data-cell-edit],[data-cell-retry],[data-team-remove],[data-resource-edit],[data-resource-remove]');
    const cell = trigger?.closest('[data-edition-cell]');
    if (!cell || !editable(getEdition(cell.dataset.editionId)) || (!allowMobile && window.matchMedia('(max-width: 767px)').matches)) return;
    event.preventDefault(); event.stopPropagation();
    if (cell.getAttribute('aria-busy') === 'true') return;
    if (active?.busy || active?.confirming) return;
    close({ focus: false }); const ticket = ++sequence;
    loading = true;
    openingCell = cell;
    trigger.disabled = true;
    try {
      const key = keyOf(cell.dataset.editionId, cell.dataset.editionCell);
      const draft = trigger.hasAttribute('data-cell-retry') ? failures.get(key) : null;
      const context = (!draft && cache.get(key)) || await request(cell.dataset.editionId, cell.dataset.editionCell);
      if (ticket !== sequence || !cell.isConnected) return;
      cache.set(key, context);
      trigger.disabled = false;
      // Provider IDs are no longer unique. Never replay an uncertain add or relocate a
      // failed edit by provider ID after the repeater has changed.
      if (draft && resourceKeys[context.field] && draft.context.version !== context.version) {
        const fresh = await request(context.id, context.field, 'read', { reconcile: true });
        await onSaved(fresh.editions || []);
        failures.delete(key);
        throw new Error('Les liens ont changé depuis cette tentative. Vérifiez le tableau actualisé puis ouvrez le lien souhaité.');
      }
      if (!draft && resourceKeys[context.field] && (trigger.hasAttribute('data-resource-edit') || trigger.hasAttribute('data-resource-remove'))) {
        // A fresh context can follow an older rendered row. Repeated provider IDs alone
        // cannot establish that the clicked link still occupies the same position.
        const signature = rows => JSON.stringify((rows || []).map(row => [Number(row.ID), context.field === 'guide' ? '' : String(row.capacity ?? ''), String(row.cost ?? ''), String(row.paid ?? ''),
          ({ Traite: 'Traité', 'Non traite': 'Non traité' })[row.status] || row.status || 'Non traité', row.organizerNote || '', !!row.driverId, !!row.dispatchingSent]));
        if (signature(getEdition(context.id)?.[resourceKeys[context.field]]) !== signature(context.value)) {
          const fresh = await request(context.id, context.field, 'read', { reconcile: true });
          await onSaved(fresh.editions || []);
          throw new Error('Les liens ont changé. Le tableau a été actualisé : ouvrez à nouveau le lien souhaité.');
        }
      }
      if (trigger.hasAttribute('data-team-remove') || trigger.hasAttribute('data-resource-remove') || draft?.input.action === 'remove') {
        const input = draft ? { ...draft.input } : trigger.hasAttribute('data-team-remove') ? { action: 'remove', user: Number(trigger.dataset.teamRemove), role: trigger.dataset.role } : { action: 'remove', index: Number(trigger.dataset.resourceRemove) };
        const providerId = draft ? draft.context.value[draft.input.index]?.ID : Number(trigger.dataset.providerId);
        if (context.field !== 'team' && context.value[input.index]?.ID !== providerId) throw new Error('Ce lien a changé. Actualisez le tableau.');
        if (skipConfirmations() && !draft) {
          active = { trigger, host: cell };
          save(input, context);
          return;
        }
        const { content } = surface(trigger, 'Retirer ce lien ?');
        content.innerHTML = '<p>Le lien sera retiré de cette édition.</p><button type="button" class="crm-edition-picker-add is-danger" data-confirm-remove>Retirer</button>';
        content.querySelector('button').addEventListener('click', () => {
          save(input, context);
        });
        content.querySelector('button').focus();
      } else if (context.field === 'team') teamPicker(trigger, context);
      else if (context.field === 'status') await toggleStatus(trigger, context, draft);
      else if (['transport', 'hebergement', 'guide'].includes(context.field)) {
        const providerId = draft?.input.action === 'update' ? draft.context.value[draft.input.index]?.ID : Number(trigger.dataset.providerId);
        const index = draft?.input.action === 'update' ? draft.input.index : trigger.hasAttribute('data-resource-edit') ? Number(trigger.dataset.resourceEdit) : null;
        if (index !== null && context.value[index]?.ID !== providerId) throw new Error('Ce lien a changé. Actualisez le tableau.');
        resourcePicker(trigger, context, index, draft?.input);
      } else inline(cell, trigger, context);
      if (draft && active) {
        if (Object.hasOwn(draft.input, 'value') && active.host.querySelector('input,textarea')) active.host.querySelector('input,textarea').value = draft.input.value;
        if (resourceKeys[context.field]) {
          ['capacity', 'cost', 'paid', 'status', 'organizerNote'].forEach(name => {
            const control = active.host.querySelector(`[name="${name}"]`);
            if (control && draft.input[name] != null) { control.value = draft.input[name]; control.dispatchEvent(new Event('change',{bubbles:true})); }
          });
          ['driverShared', 'dispatchingSent'].forEach(name => {
            const toggle = active.host.querySelector(`[name="${name}"]`);
            if (toggle && typeof draft.input[name] === 'boolean') {
              toggle.checked = draft.input[name];
            }
          });
        }
        error('La dernière tentative a échoué. Vérifiez les données actualisées puis enregistrez à nouveau.');
      }
    } catch (failure) { openingCell = null; loading = false; repaint(); notify(failure.message, 'error'); }
    finally {
      if (ticket === sequence) { loading = false; openingCell = null; }
      if (trigger.isConnected) trigger.disabled = false;
      if (!active && !loading) onIdle?.();
    }
  }
  listen(root,'crm-table-settings', event => {
    if (!canEdit || !onConfirmationsChange || event.detail.table?.id !== 'editions-workspace-table') return;
    const setting = document.createElement('div');
    setting.className = 'crm-edition-confirmations-setting';
    setting.innerHTML = '<label><span>Sans confirmation</span><input type="checkbox" class="crm-toggle" role="switch" aria-label="Sans confirmation, sauf la mise en vente"><small class="sr-only">Sauf la mise en vente</small></label>';
    const button = setting.querySelector('input');button.checked=!!skipConfirmations();
    button.addEventListener('change', () => onConfirmationsChange(button.checked));
    event.detail.header.append(setting);
  });
  listen(root,'click', event => {
    const button = event.target.closest('[data-planning-publish]');
    if (!button) return;
    event.preventDefault(); event.stopPropagation();
    const id = Number(button.closest('[data-edition-cell]')?.dataset.editionId);
    const edition = getEdition(id);
    if (!button.disabled && editable(edition) && edition.teamPlanning?.canManage && edition.teamPlanning?.published === false) onPublishPlanning?.(id);
  });
  listen(root,'click', openEditor);
  listen(root,'dblclick', event => {
    if (event.target.closest('button,input,textarea,form')) return;
    const cell = event.target.closest('[data-edition-cell]') || event.target.closest('td')?.querySelector('[data-edition-cell]');
    if (!cell || !['places', 'price', 'advance', 'singleSupplement', 'notes'].includes(cell.dataset.editionCell)) return;
    event.preventDefault(); event.stopPropagation();
    cell.querySelector('[data-cell-edit]')?.click();
  });

  listen(document,'keydown', event => { if (event.key === 'Escape' && (!event.target.closest?.('dialog') || event.target.closest('dialog') === active?.host) && (loading || (active && !active.host.contains(event.target)))) close(); });
  listen(window,'resize', () => { if (!allowMobile && window.matchMedia('(max-width: 767px)').matches) close({ focus: false }); });
  listen(window,'beforeunload', event => {
    if (!pending.size) return;
    event.preventDefault(); event.returnValue = '';
  });
  return { scalar, team, resource, status, close, preload, project, repaint, isEditing: () => !!active || loading, hasPending:()=>pending.size>0,
    hasDraft:()=>!!active?.host?.querySelector('form,input,textarea'),destroy(){if(pending.size)return false;close({focus:false,force:true});generation++;listeners.abort();cache.clear();return true;} };
};

window.TriplanEditionQuickFilter = {
  matches(edition, filter, today) {
    if (!filter) return true;
    const date = String(edition.start || '').slice(0, 10);
    if (!date || edition.statusCategory === 'trash') return false;
    const past = edition.isPast ?? (edition.statusCategory === 'ended' || date < today);
    const canceled = edition.statusCategory === 'canceled';
    if (filter === 'upcoming') return edition.lifecycleStatus === 'upcoming' && !canceled;
    if (filter === 'past') return past && !canceled;
    if (filter === 'canceled_past') return past && canceled;
    if (filter === 'canceled') return !past && canceled;
    if (date < today || canceled || past) return false;
    if (filter === 'available' || filter === 'unavailable') return edition.statusCategory === filter;
    const end = new Date(`${today}T12:00:00`); end.setDate(end.getDate() + (filter === 'next30' ? 29 : 14));
    const endDay = `${end.getFullYear()}-${String(end.getMonth() + 1).padStart(2, '0')}-${String(end.getDate()).padStart(2, '0')}`;
    return ['next15', 'next30'].includes(filter) && date <= endDay;
  },
};
