/* « Historique des fiches » (#668): the classic /CRM/object-history page (admin/pages/object-history.php,
   assets/js/admin/object-history.js) over the unchanged triplan_object_history action (HistoryAdmin::handle) and the
   core's historyNonce. Its operations and payloads are the classic page's, field for field:
   - list: object_type, object_id, actor_id, event_action, cursor (30 versions a page, « Afficher plus »);
   - detail: version_id, compare_id (the changed fields of a version, or between two versions of the same record);
   - preview, restore: version_id, side (before / after), then the preview's fingerprint and the chosen paths.
   Detail, preview and restore never send object_id: with one, Access::ajaxPermissions would switch from the page's
   right (developer-settings.object-history) to the record's own. The action admits administrators only
   (manage_options, `canViewRevisions` in the shell). The restore preview is shown in place, with the record panel's
   restore presentation (actions.css .next-restore-*): restorable fields are ticked, protected ones show their reason,
   and nothing is written before « Confirmer la restauration ». Values are user content: always set as text.
   ?object_id=, ?event_action=, ?object_type= and ?actor_id= prefill the filters (the classic GET filters). */
(() => {
  'use strict';
  const ACTION = 'triplan_object_history';
  const ACTIONS = {created:'Création', updated:'Modification', concurrent:'Changements simultanés / attribution à vérifier', deleted:'Suppression définitive',
    trashed:'Mise à la corbeille', untrashed:'Restauration depuis la corbeille', restored:'Restauration de champs',
    trash_receipt:'Mise à la corbeille confirmée · preuve récupérée', restore_receipt:'Restauration confirmée · preuve récupérée'};
  // The classic filter's choices, in its order.
  const FILTERS = [['', 'Toutes les actions'], ['lifecycle', 'Suppressions et restaurations'], ['trashed', 'Mise à la corbeille'],
    ['untrashed', 'Restauration depuis la corbeille'], ['deleted', 'Suppression définitive'], ['restored', 'Restauration de champs'],
    ['updated', 'Modification'], ['created', 'Création'], ['concurrent', 'Changements simultanés']];
  const SOURCES = {cron:'Automatisation', cli:'Import / commande', rest:'Application / API', 'wp-admin':'Administration WordPress', website:'Site web'};
  const EMPTY = 'Sélectionnez une version pour voir les champs modifiés.';
  const messages = {session:'Session indisponible. Rechargez la page pour vous reconnecter.', offline:'Connexion impossible. Réessayez.',
    invalid:'Réponse invalide ou session expirée. Rechargez la page.', denied:'Accès refusé ou session expirée. Rechargez la page.',
    failed:'Impossible de charger l’historique.', incomplete:'Réponse du serveur incomplète.',
    uncertain:'Résultat de la restauration inconnu.'};
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
  const icon = name => '<i class="fa-solid fa-'+name+'" aria-hidden="true"></i>';
  const positive = value => { const number = Number(value); return Number.isSafeInteger(number) && number > 0 ? number : 0; };

  function sourceLabel(source) {
    const value = String(source || '');
    if (value.startsWith('crm:restore:')) return 'Restauration CRM';
    if (value.startsWith('crm:lead-trash-job:')) return 'Action CRM en arrière-plan · utilisateur demandeur';
    if (value === 'crm:job-receipt') return 'Tâche CRM sauvegardée · heure de la demande';
    if (value.startsWith('ajax:')) return 'CRM / formulaire';
    return SOURCES[value] || value;
  }

  /** The stored UTC time (Y-m-d H:i:s) in the reader's time zone, as the classic page shows it. */
  function when(value) {
    const raw = String(value || ''), parsed = new Date(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(raw) ? raw.replace(' ', 'T')+'Z' : raw);
    return Number.isNaN(parsed.getTime()) ? raw : parsed.toLocaleString(window.CrmNextI18n?.intl || 'fr-FR');
  }

  function node(tag, text, className) {
    const element = document.createElement(tag);
    if (text !== undefined && text !== null) element.textContent = text;
    if (className) element.className = className;
    return element;
  }

  function button(label, className = 'button soft', symbol = '') {
    const element = node('button', undefined, className);
    element.type = 'button';
    if (symbol) element.insertAdjacentHTML('afterbegin', icon(symbol));
    element.append(node('span', label));
    return element;
  }

  /** A PHP array becomes [] in JSON when empty: both mean no changes. */
  const entries = changes => changes && typeof changes === 'object' && !Array.isArray(changes) ? Object.entries(changes) : [];

  function mount(host, options = {}) {
    const transport = () => options.transport || window.CrmNextTransport;
    const notice = options.notice || (() => {});
    const types = options.types && typeof options.types === 'object' ? options.types : {};
    const nonce = () => options.nonce || window.CrmNextConfig?.historyNonce || '';
    const events = new AbortController(), on = (target, type, handler) => target.addEventListener(type, handler, {signal:events.signal});
    const q = selector => host.querySelector(selector);
    let cursor = null, listSequence = 0, detailSequence = 0, restoring = false, dead = false, selected = '';

    const typeLabel = type => types[type] || type || 'Fiche';
    const actor = row => (row.actor_name || 'Utilisateur inconnu')+(positive(row.actor_id) ? ' (#'+positive(row.actor_id)+')' : '');
    const query = new URLSearchParams(options.search ?? location.search);
    const initial = {
      event_action:FILTERS.some(([value]) => value && value === query.get('event_action')) ? query.get('event_action') : '',
      object_type:Object.hasOwn(types, query.get('object_type') || '') ? query.get('object_type') : '',
      object_id:positive(query.get('object_id')) || '', actor_id:positive(query.get('actor_id')) || '',
    };

    const head = '<header class="al-head"><p class="al-eyebrow">'+icon('clock-rotate-left')+'Traçabilité</p><h1>Historique des fiches</h1>'
      +'<p>Retrouvez qui a supprimé, restauré ou modifié une fiche, et à quel moment.</p></header>';
    if (!options.canView) {
      host.innerHTML = '<div class="al-page oh-page">'+head+'<section class="card oh-denied" role="status">'+icon('lock')
        +'<div><h2>Historique réservé aux administrateurs</h2><p>Demandez à un administrateur de consulter ou restaurer une version.</p></div></section></div>';
      return {ready:Promise.resolve(), hasPending:() => false, destroy() { dead = true; events.abort(); }};
    }

    const select = (name, label, choices) => '<label class="field"><span>'+esc(label)+'</span><select name="'+name+'">'
      +choices.map(([value, text]) => '<option value="'+esc(value)+'"'+(String(initial[name]) === value ? ' selected' : '')+'>'+esc(text)+'</option>').join('')+'</select></label>';
    const number = (name, label) => '<label class="field"><span>'+esc(label)+'</span><input name="'+name+'" type="number" min="1" step="1" inputmode="numeric" value="'+esc(initial[name])+'"></label>';
    host.innerHTML = '<div class="al-page oh-page">'+head
      +'<p class="al-notice oh-scope">L’historique commence à l’activation de cette fonctionnalité. Les paiements, stocks, statuts et relations se corrigent depuis leur module métier.</p>'
      +(options.captureError ? '<p class="al-notice is-error" role="alert">'+icon('triangle-exclamation')+' Une capture a échoué. L’historique peut être incomplet ; consultez les journaux serveur.</p>' : '')
      +'<form class="card oh-filters" data-oh-filters novalidate><fieldset class="oh-filter-fields" data-oh-fields><legend class="sr-only">Filtrer les versions</legend>'
      +select('event_action', 'Action', FILTERS)+select('object_type', 'Type de fiche', [['', 'Tous les types'], ...Object.entries(types).map(([value, label]) => [value, String(label)])])
      +number('object_id', 'N° de fiche')+number('actor_id', 'N° utilisateur')
      +'<div class="oh-filter-actions"><button type="submit" class="button primary">'+icon('filter')+'<span>Filtrer</span></button>'
      +'<button type="button" class="button soft" data-oh-lifecycle>'+icon('trash-arrow-up')+'<span>Suppressions et restaurations</span></button>'
      +'<button type="button" class="icon-button oh-refresh" data-oh-refresh aria-label="Actualiser les versions" title="Actualiser">'+icon('rotate-right')+'</button></div>'
      +'</fieldset></form>'
      +'<p class="oh-status" data-oh-status role="status" aria-live="polite" hidden></p>'
      +'<div class="oh-layout">'
      +'<section class="card oh-list" aria-labelledby="oh-list-title"><h2 id="oh-list-title" class="oh-pane-title">Versions enregistrées</h2>'
      +'<div class="next-revisions-list oh-versions" data-oh-list></div>'
      +'<button type="button" class="button soft oh-more" data-oh-more hidden>'+icon('chevron-down')+'<span>Afficher plus</span></button></section>'
      +'<section class="card oh-detail" data-oh-detail tabindex="-1" aria-label="Comparaison de versions"><p class="next-revision-empty">'+EMPTY+'</p></section>'
      +'</div></div>';
    const form = q('[data-oh-filters]'), fields = q('[data-oh-fields]'), list = q('[data-oh-list]'), detail = q('[data-oh-detail]');
    const status = q('[data-oh-status]'), more = q('[data-oh-more]');
    window.PrototypeControls?.enhance?.(form);

    function say(text, error = false) {
      status.textContent = text;
      status.hidden = !text;
      status.classList.toggle('is-error', error);
      status.setAttribute('role', error ? 'alert' : 'status');
    }

    function request(operation, values = {}, extra = {}) {
      const token = nonce();
      if (!token) return Promise.reject(Object.assign(new Error(messages.session), {confirmed:true}));
      // Reads stop with the page; a restore is never aborted (its answer decides what the user sees next).
      return transport().read(ACTION, {operation, ...values}, extra.write ? undefined : events.signal, 'POST', {nonce:token, object:true, messages, ...extra});
    }

    // Read from the controls themselves: disabled controls would drop out of a FormData and lose the active filters.
    const filters = () => Object.fromEntries(['object_type', 'object_id', 'actor_id', 'event_action'].map(name => [name, String(form.elements.namedItem(name)?.value || '')]));

    function markSelected() {
      list.querySelectorAll('[data-oh-version]').forEach(entry => entry.setAttribute('aria-current', String(entry.dataset.ohVersion === selected)));
    }

    function skeleton() {
      list.replaceChildren(...Array.from({length:4}, () => {
        const row = node('div', undefined, 'oh-skeleton');
        row.innerHTML = '<span class="skeleton-bar" style="width:70%"></span><span class="skeleton-bar" style="width:90%"></span><span class="skeleton-bar" style="width:55%"></span>';
        return row;
      }));
    }

    function entry(row) {
      const element = node('button', undefined, 'next-revision-entry oh-version');
      element.type = 'button';
      element.dataset.ohVersion = String(row.id);
      element.setAttribute('aria-current', String(String(row.id) === selected));
      const record = typeLabel(row.object_type)+' #'+row.object_id;
      element.append(node('strong', row.object_title || 'Fiche #'+row.object_id),
        node('span', (ACTIONS[row.action] || row.action)+' · '+record+' · Version #'+row.id),
        node('small', when(row.created_at)+' · '+actor(row)+' · '+sourceLabel(row.source)));
      if (positive(row.restored_from)) element.append(node('small', 'Depuis la version #'+positive(row.restored_from)));
      return element;
    }

    async function load(append = false) {
      if (restoring || dead) return;
      const sequence = ++listSequence;
      if (!append) {
        detailSequence++;
        selected = '';
        detail.replaceChildren(node('p', EMPTY, 'next-revision-empty'));
        detail.removeAttribute('aria-busy');
        skeleton();
      }
      more.disabled = true;
      list.setAttribute('aria-busy', 'true');
      say('Chargement des versions…');
      try {
        const values = filters();
        if (append && cursor) values.cursor = String(cursor);
        const result = await request('list', values);
        if (dead || sequence !== listSequence) return;
        if (!Array.isArray(result.items)) throw new Error(messages.incomplete);
        if (!append) list.replaceChildren();
        result.items.forEach(row => list.append(entry(row)));
        cursor = positive(result.cursor) || null;
        more.hidden = !cursor;
        if (!list.children.length) list.append(node('p', 'Aucun changement enregistré pour ces filtres.', 'next-revision-empty'));
        say('');
      } catch (error) {
        if (dead || sequence !== listSequence || error.name === 'AbortError') return;
        if (!append) list.replaceChildren(node('p', 'Versions indisponibles.', 'next-revision-empty'));
        say(error.message || messages.failed, true);
      } finally {
        if (!dead && sequence === listSequence) { more.disabled = false; list.removeAttribute('aria-busy'); }
      }
    }

    function valueColumn(caption, value) {
      const column = node('div');
      column.append(node('span', caption), node('pre', String(value ?? ''), 'next-revision-value'));
      return column;
    }

    /** One field: its label and storage key, then both values side by side. A restore preview ticks restorable fields. */
    function fieldRow(path, change, captions, restore = null) {
      const row = node('div', undefined, 'next-restore-field oh-field');
      const label = node(restore && change.restorable ? 'label' : 'div', undefined, 'oh-field-label');
      if (restore && change.restorable) {
        const input = node('input');
        input.type = 'checkbox'; input.value = path; input.checked = true; input.dataset.ohRestoreField = '';
        label.append(input);
      }
      label.append(node('strong', String(change.label || path)), node('code', path, 'oh-key'));
      row.append(label);
      if (restore && !change.restorable) {
        const reason = node('p', undefined, 'oh-protected');
        reason.insertAdjacentHTML('afterbegin', icon('lock'));
        reason.append(node('span', String(change.reason || 'Champ protégé : corrigez-le depuis son module métier.')));
        row.append(reason);
      }
      const values = node('div', undefined, 'next-restore-comparison');
      values.append(valueColumn(captions[0], change.before_display), valueColumn(captions[1], change.after_display));
      row.append(values);
      return row;
    }

    function comparison(changes) {
      const rows = entries(changes);
      if (!rows.length) return node('p', 'Aucune différence entre ces versions.', 'next-revision-empty');
      const container = node('div', undefined, 'oh-changes');
      rows.forEach(([path, change]) => container.append(fieldRow(path, change || {}, ['Avant', 'Après'])));
      return container;
    }

    /** Beside the list the comparison is already in view. Stacked below it, it is brought to the top of the page:
        focus alone centres a pane taller than the page and hides its title (staging, 375 px). */
    function focusDetail() {
      if (!detail.isConnected) return;
      detail.scrollTop = 0;
      const beside = getComputedStyle(q('.oh-layout')).display === 'grid';
      detail.focus({preventScroll:true});
      if (!beside) detail.scrollIntoView?.({block:'start'});
    }

    async function show(id, compareId = '') {
      if (restoring || dead) return;
      const sequence = ++detailSequence;
      detail.setAttribute('aria-busy', 'true');
      say('Chargement de la comparaison…');
      try {
        const result = await request('detail', {version_id:String(id), compare_id:String(compareId || '')});
        if (dead || sequence !== detailSequence) return;
        selected = String(id);
        markSelected();
        render(result, String(id), String(compareId || ''));
        say('');
        focusDetail();
      } catch (error) {
        if (dead || sequence !== detailSequence || error.name === 'AbortError') return;
        say(error.message || messages.failed, true);
        // A refused comparison of the version on screen: say it under its field too (U02).
        if (compareId && selected === String(id)) compareError(error.message || messages.failed);
      } finally {
        if (!dead && sequence === detailSequence) detail.removeAttribute('aria-busy');
      }
    }

    function compareError(text) {
      const input = detail.querySelector('[name="compare_id"]'), line = detail.querySelector('[data-oh-compare-error]');
      if (!input || !line) return;
      line.textContent = text; line.hidden = !text;
      if (text) { input.setAttribute('aria-invalid', 'true'); input.setAttribute('aria-describedby', line.id); input.focus(); }
      else { input.removeAttribute('aria-invalid'); input.removeAttribute('aria-describedby'); }
    }

    function render(result, id, compareId) {
      detail.setAttribute('aria-label', 'Version #'+id);
      const header = node('header', undefined, 'next-revision-header');
      header.append(node('h3', (result.object_title || 'Fiche')+' · Version #'+id));
      const record = typeLabel(result.object_type)+' #'+result.object_id;
      if (result.created_at) header.append(node('p', (ACTIONS[result.action] || result.action)+' · '+record+' · '+when(result.created_at)+' · '+actor(result)+' · '+sourceLabel(result.source)));
      detail.replaceChildren(header);
      if (result.source === 'crm:job-receipt') {
        detail.append(node('p', 'Le résultat sauvegardé confirme l’exécution de cette tâche. L’heure affichée est celle de sa demande. Cette preuve ne contient pas d’ancienne version des champs de la fiche.', 'next-revision-notice'));
        return;
      }
      if (result.record_state === 'deleted') detail.append(node('p', 'Cette fiche a été supprimée définitivement. Son historique reste consultable ; elle ne peut pas être recréée depuis les versions.', 'next-revision-notice'));
      if (result.record_state === 'trash') detail.append(node('p', 'Cette fiche est dans la corbeille. Utilisez la restauration de sa liste métier pour la remettre en service.', 'next-revision-notice'));
      if (result.concurrent) detail.append(node('p', 'Cette capture contient des changements simultanés ou non attribuables. Tous les champs affichés ne proviennent pas nécessairement de cet utilisateur.', 'next-revision-notice is-warning'));

      const compare = node('form', undefined, 'oh-compare');
      compare.noValidate = true;
      const field = node('label', undefined, 'field oh-compare-field'), input = node('input');
      input.type = 'number'; input.min = '1'; input.step = '1'; input.inputMode = 'numeric'; input.required = true; input.value = compareId; input.name = 'compare_id';
      field.append(node('span', 'Comparer avec la version n°'), input);
      const submit = button('Comparer', 'button soft', 'code-compare');
      submit.type = 'submit';
      compare.append(field, submit);
      if (compareId) {
        const reset = button('Ce changement seul', 'button quiet', 'xmark');
        reset.addEventListener('click', () => { void show(id); });
        compare.append(reset);
      }
      const problem = node('p', undefined, 'oh-compare-error');
      problem.id = 'oh-compare-error'; problem.dataset.ohCompareError = ''; problem.hidden = true;
      compare.addEventListener('submit', event => {
        event.preventDefault();
        const other = positive(input.value);
        if (!other) { compareError('Saisissez le numéro d’une autre version de la même fiche.'); return; }
        compareError('');
        void show(id, String(other));
      });
      on(input, 'input', () => { if (input.hasAttribute('aria-invalid')) compareError(''); });
      detail.append(compare, problem);
      if (compareId) detail.append(node('p', 'Version #'+compareId+' → version #'+id, 'oh-compare-line'));

      const restore = node('div', undefined, 'oh-restore-actions');
      if (result.has_before) { const action = button('Restaurer l’état avant ce changement', 'button soft', 'rotate-left'); action.dataset.ohRestore = 'before'; action.addEventListener('click', () => { void preview(id, 'before'); }); restore.append(action); }
      if (result.has_after) { const action = button('Restaurer cette version', 'button soft', 'clock-rotate-left'); action.dataset.ohRestore = 'after'; action.addEventListener('click', () => { void preview(id, 'after'); }); restore.append(action); }
      if (restore.children.length) detail.append(restore);
      detail.append(comparison(result.changes));
    }

    async function preview(id, side) {
      if (restoring || dead) return;
      const sequence = ++detailSequence;
      detail.setAttribute('aria-busy', 'true');
      say('Préparation de la restauration…');
      try {
        const result = await request('preview', {version_id:id, side});
        if (dead || sequence !== detailSequence) return;
        if (String(result.version_id) !== id || result.side !== side || typeof result.fingerprint !== 'string' || !result.fingerprint || !result.changes || typeof result.changes !== 'object') {
          throw new Error('Aperçu de restauration invalide. Réessayez.');
        }
        const rows = entries(result.changes), restorable = rows.filter(([, change]) => change?.restorable === true), locked = rows.filter(([, change]) => change?.restorable !== true);
        detail.setAttribute('aria-label', 'Restauration de la version #'+id);
        const header = node('header', undefined, 'next-revision-header');
        header.append(node('h3', 'Restaurer la version #'+id+' ?'),
          node('p', 'Fiche #'+result.object_id+' · '+(side === 'before' ? 'État avant' : 'État après')+' cette version. Seuls les champs cochés seront restaurés. Une nouvelle version sera enregistrée.'));
        const set = node('fieldset', undefined, 'next-restore-fields');
        set.append(node('legend', 'Champs à restaurer', 'sr-only'));
        [...restorable, ...locked].forEach(([path, change]) => set.append(fieldRow(path, change || {}, ['Valeur actuelle', 'Valeur à restaurer'], true)));
        detail.replaceChildren(header);
        if (!rows.length) detail.append(node('p', 'Aucune différence avec la fiche actuelle.', 'next-revision-empty'));
        else if (!restorable.length) detail.append(node('p', 'Aucun champ restaurable ne diffère de la fiche actuelle.', 'next-revision-empty'));
        if (rows.length) detail.append(set);
        const actions = node('div', undefined, 'next-restore-actions');
        const cancel = button('Annuler'), confirm = button('Confirmer la restauration', 'button primary', 'check');
        confirm.dataset.ohConfirm = '';
        const sync = () => { confirm.disabled = restoring || !set.querySelector('[data-oh-restore-field]:checked'); };
        set.addEventListener('change', sync);
        cancel.addEventListener('click', () => { if (!restoring) void show(id); });
        confirm.addEventListener('click', () => { void apply(id, side, result.fingerprint, set); });
        actions.append(cancel, confirm);
        detail.append(actions);
        sync();
        say('');
        focusDetail();
      } catch (error) {
        if (dead || sequence !== detailSequence || error.name === 'AbortError') return;
        say(error.message || messages.failed, true);
      } finally {
        if (!dead && sequence === detailSequence) detail.removeAttribute('aria-busy');
      }
    }

    function lock(state) {
      fields.disabled = state;
      host.querySelectorAll('.oh-list button, .oh-detail button, .oh-detail input').forEach(control => { control.disabled = state; });
      window.PrototypeControls?.enhance?.(form);
    }

    async function apply(id, side, fingerprint, set) {
      if (restoring || dead) return;
      const paths = [...set.querySelectorAll('[data-oh-restore-field]:checked')].map(input => input.value);
      if (!paths.length) return;
      restoring = true;
      detailSequence++;
      lock(true);
      detail.setAttribute('aria-busy', 'true');
      say('Restauration en cours…');
      let result;
      try {
        result = await request('restore', {version_id:id, side, fingerprint, paths:JSON.stringify(paths)}, {write:true});
        if (!positive(result.version_id)) throw Object.assign(new Error('Résultat de restauration incomplet.'), {uncertain:true});
      } catch (error) {
        restoring = false;
        if (dead) return;
        lock(false);
        detail.removeAttribute('aria-busy');
        if (error.confirmed && !error.uncertain) {
          // Refused before any write (changed record, someone else editing it, protected field): prepare a new preview.
          say(error.message || messages.failed, true);
          const again = button('Revoir la version', 'button soft', 'rotate-right');
          again.addEventListener('click', () => { void show(id); });
          detail.replaceChildren(node('p', 'La restauration n’a pas été effectuée. Revoyez la version pour préparer un nouvel aperçu.', 'next-revision-notice'), again);
        } else {
          // A lost answer may follow a committed write: never replay it; read the versions again first.
          say((error.message || messages.uncertain)+' Rechargez les versions avant de réessayer.', true);
          const reload = button('Recharger les versions', 'button soft', 'rotate-right');
          reload.addEventListener('click', () => { void load(); });
          detail.replaceChildren(node('p', 'Vérifiez la dernière version enregistrée avant de relancer une restauration.', 'next-revision-notice is-warning'), reload);
        }
        return;
      }
      restoring = false;
      if (dead) return;
      lock(false);
      detail.removeAttribute('aria-busy');
      const done = positive(result.restored_fields)+' champ(s) restauré(s). Version #'+positive(result.version_id)+' enregistrée.';
      notice(done);
      await load();
      await show(String(positive(result.version_id)));
      if (!dead && !status.classList.contains('is-error')) say(done);
    }

    on(form, 'submit', event => { event.preventDefault(); void load(); });
    on(form, 'change', event => { if (event.target.matches('select')) void load(); });
    on(q('[data-oh-lifecycle]'), 'click', () => {
      const field = form.elements.namedItem('event_action');
      field.value = 'lifecycle';
      window.PrototypeControls?.enhance?.(form);
      void load();
    });
    on(q('[data-oh-refresh]'), 'click', () => { void load(); });
    on(more, 'click', () => { void load(true); });
    on(list, 'click', event => {
      const target = event.target.closest('[data-oh-version]');
      if (target && list.contains(target)) void show(target.dataset.ohVersion);
    });
    // Up and down move between versions, as in a list.
    on(list, 'keydown', event => {
      if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key) || !event.target.matches?.('[data-oh-version]')) return;
      const items = [...list.querySelectorAll('[data-oh-version]')], index = items.indexOf(event.target);
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : Math.min(items.length - 1, Math.max(0, index + (event.key === 'ArrowDown' ? 1 : -1)));
      event.preventDefault();
      items[next]?.focus();
    });

    const ready = load();
    return {ready, hasPending:() => restoring,
      destroy() { dead = true; events.abort(); window.PrototypeControls?.release?.(host); }};
  }

  window.TriplanNextObjectHistory = {mount};
})();
