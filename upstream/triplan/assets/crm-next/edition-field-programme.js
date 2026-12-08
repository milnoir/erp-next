/* Edition « Programme terrain » in CRM Next (#832): the steps the accompagnateur follows in the
   field app, each with its consignes, and what the field has already ticked. The office replaces
   the steps through the edition lease; ticks never invalidate that edit (separate version) and
   arrive with the workspace heartbeat, never a timer of this block. An edition without steps of
   its own follows its destination's programme (#1057); the step editor is shared with that
   destination template (destination « Terrain » section). */
(() => {
  'use strict';
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon = name => '<i class="fa-solid fa-'+name+'" aria-hidden="true"></i>';
  const MAX_STEPS = 150, MAX_CONSIGNES = 15, MAX_DAY = 60;
  const available = record => Number(record?.id) > 0 && !record.trashed && window.TriplanNextConfig?.fieldProgramme === true;
  /** « 1 », « J1 » or « Jour 1 »; legacy text days (« Vendredi ») have no number. */
  const dayNumber = value => { const match = /^\s*(?:j(?:our)?\s*)?(\d{1,2})\s*$/i.exec(String(value ?? '')); const day = match ? Number(match[1]) : 0; return day >= 1 && day <= MAX_DAY ? day : 0; };
  function dayDate(start, day) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(start || ''));
    return match && day ? new Date(Date.UTC(+match[1], +match[2]-1, +match[3]+day-1)).toISOString().slice(0, 10) : '';
  }
  const dayLabel = (jour, start) => { const day = dayNumber(jour), date = dayDate(start, day); return day ? 'Jour '+day+(date ? ' · '+(window.TriplanNextFormat?.date?.(date) || date) : '') : String(jour || 'Jour non renseigné'); };
  const stamp = value => { const date = new Date(value); return Number.isNaN(date.getTime()) ? '' : date.toLocaleString('fr-FR', {day:'2-digit', month:'2-digit', hour:'2-digit', minute:'2-digit'}); };
  const webHref = value => { try { const url = new URL(String(value || '')); return ['http:','https:'].includes(url.protocol) ? url.href : ''; } catch { return ''; } };
  const consigneCount = steps => steps.reduce((total, step) => { for (const item of step.consignes || []) { total.all++; if (item.fait) total.done++; } return total; }, {all:0, done:0});
  let editors = 0;

  /**
   * The step editor: day, time, step, remark, Maps link and up to 15 consignes per step. Ids already
   * known are kept; new steps and consignes get theirs from the server. Shared by the edition block
   * and the destination's programme template (#1057).
   * @param {{steps?: object[], start?: string, onChange?: Function}} options start: departure day (YYYY-MM-DD) for the date hints
   */
  function editor({steps = [], start = '', onChange} = {}) {
    const scope = 'epg-'+(++editors);
    let dirty = false, locked = false, hints = 0;
    const root = document.createElement('div');
    root.className = 'edition-programme-editor';
    function changed() { dirty = true; onChange?.(); }
    function consigneField(item, stepIndex, index) {
      return '<li class="edition-programme-consigne-field" data-epg-consigne="'+esc(item.id || '')+'"><label class="field"><span class="sr-only">Consigne '+(index+1)+' de l’étape '+(stepIndex+1)+'</span><input type="text" name="texte" maxlength="240" value="'+esc(item.texte || '')+'" placeholder="Consigne"></label>'
        +'<button type="button" class="icon-button" data-epg-action="remove-consigne" aria-label="Retirer la consigne '+(index+1)+' de l’étape '+(stepIndex+1)+'" title="Retirer la consigne">'+icon('xmark')+'</button></li>';
    }
    function stepField(step, index) {
      const numeric = !step.jour || dayNumber(step.jour) > 0, day = dayNumber(step.jour), date = dayDate(start, day), consignes = step.consignes || [], hint = scope+'-day-'+(++hints);
      const dayInput = numeric
        ? '<input type="number" name="jour" min="1" max="'+MAX_DAY+'" step="1" inputmode="numeric" required value="'+(day || '')+'" aria-describedby="'+hint+'">'
        : '<input type="text" name="jour" maxlength="40" required value="'+esc(step.jour)+'" aria-describedby="'+hint+'">';
      return '<fieldset class="edition-programme-field" data-epg-step="'+esc(step.id || '')+'"><legend>Étape '+(index+1)+'</legend>'
        +'<button type="button" class="icon-button edition-programme-remove" data-epg-action="remove-step" aria-label="Supprimer l’étape '+(index+1)+'" title="Supprimer l’étape">'+icon('trash')+'</button>'
        +'<div class="edition-programme-grid"><label class="field">Jour'+dayInput+'<small class="field-hint" id="'+hint+'" data-epg-date>'+esc(date ? window.TriplanNextFormat?.date?.(date) || date : '')+'</small></label>'
        +'<label class="field">Heure<input type="time" name="heure" value="'+esc(/^\d{2}:\d{2}$/.test(step.heure || '') ? step.heure : '')+'"></label>'
        +'<label class="field epg-etape">Étape<input type="text" name="etape" maxlength="160" required value="'+esc(step.etape || '')+'" placeholder="Départ de Rabat, déjeuner, visite…"></label>'
        +'<label class="field epg-remarque">Remarque<input type="text" name="remarque" maxlength="300" value="'+esc(step.remarque || '')+'"></label>'
        +'<label class="field epg-maps">Lien Maps<input type="url" name="lien_maps" inputmode="url" value="'+esc(step.lien_maps || '')+'" placeholder="https://maps.app.goo.gl/…"></label></div>'
        +'<div class="edition-programme-consigne-list"><span class="edition-programme-label">Consignes</span><ul>'+consignes.map((item, position) => consigneField(item, index, position)).join('')+'</ul>'
        +'<button type="button" class="button soft compact" data-epg-action="add-consigne"'+(consignes.length >= MAX_CONSIGNES ? ' disabled' : '')+'>'+icon('plus')+'Ajouter une consigne</button></div></fieldset>';
    }
    root.innerHTML = '<div data-epg-steps>'+steps.map(stepField).join('')+'</div>'
      +'<button type="button" class="button soft compact" data-epg-action="add-step">'+icon('plus')+'Ajouter une étape</button>'
      +'<p class="edition-programme-error" role="alert" data-epg-error hidden></p>';
    const list = root.querySelector('[data-epg-steps]'), error = root.querySelector('[data-epg-error]');
    /** The draft as the server expects it, in the order shown. */
    function values() {
      return [...root.querySelectorAll('[data-epg-step]')].map(node => {
        const value = name => node.querySelector('[name="'+name+'"]')?.value.trim() || '';
        return {id:node.dataset.epgStep || '', jour:value('jour'), heure:value('heure'), etape:value('etape'), remarque:value('remarque'), lien_maps:value('lien_maps'),
          consignes:[...node.querySelectorAll('[data-epg-consigne]')].map(item => ({id:item.dataset.epgConsigne || '', texte:item.querySelector('input').value.trim()})).filter(item => item.texte)};
      });
    }
    function renumber() {
      root.querySelectorAll('[data-epg-step]').forEach((node, index) => {
        node.querySelector('legend').textContent = 'Étape '+(index+1);
        const remove = node.querySelector('[data-epg-action="remove-step"]'); remove.setAttribute('aria-label', 'Supprimer l’étape '+(index+1));
        node.querySelectorAll('[data-epg-consigne]').forEach((item, position) => {
          item.querySelector('.sr-only').textContent = 'Consigne '+(position+1)+' de l’étape '+(index+1);
          item.querySelector('[data-epg-action]').setAttribute('aria-label', 'Retirer la consigne '+(position+1)+' de l’étape '+(index+1));
        });
        node.querySelector('[data-epg-action="add-consigne"]').disabled = locked || node.querySelectorAll('[data-epg-consigne]').length >= MAX_CONSIGNES;
      });
      root.querySelector('[data-epg-action="add-step"]').disabled = locked || root.querySelectorAll('[data-epg-step]').length >= MAX_STEPS;
    }
    /** Names the first invalid field (« Étape 2 : … ») and focuses it. */
    function validate() {
      for (const input of root.querySelectorAll('[data-epg-step] input')) {
        if (input.name === 'lien_maps' && input.value.trim() && !webHref(input.value.trim())) { input.setCustomValidity('Le lien doit commencer par https://.'); }
        else input.setCustomValidity('');
        if (!input.checkValidity()) { const step = input.closest('[data-epg-step]')?.querySelector('legend')?.textContent || ''; showError(step+' : '+(input.validationMessage || 'valeur invalide')+'.'); input.focus(); return false; }
      }
      showError(''); return true;
    }
    function showError(text) { error.hidden = !text; error.textContent = text; }
    function lock(value) {
      locked = value;
      root.querySelectorAll('input,button').forEach(node => { node.disabled = value; });
      if (!value) renumber();
    }
    root.addEventListener('input', event => {
      if (!event.target.closest('[data-epg-step]')) return;
      if (!dirty) changed();
      if (event.target.name === 'jour') {
        const date = dayDate(start, dayNumber(event.target.value)), hint = event.target.closest('label').querySelector('[data-epg-date]');
        if (hint) hint.textContent = date ? window.TriplanNextFormat?.date?.(date) || date : '';
      }
    });
    root.addEventListener('click', event => {
      const target = event.target.closest('[data-epg-action]'); if (!target || target.disabled || locked || !root.contains(target)) return;
      const action = target.dataset.epgAction, steps = root.querySelectorAll('[data-epg-step]');
      if (action === 'add-step') {
        if (steps.length >= MAX_STEPS) return;
        const jour = steps[steps.length-1]?.querySelector('[name="jour"]')?.value || '1';
        list.insertAdjacentHTML('beforeend', stepField({id:'', jour, heure:'', etape:'', consignes:[]}, steps.length));
        renumber(); changed();
        list.lastElementChild.querySelector('[name="etape"]').focus();
      } else if (action === 'remove-step') {
        const node = target.closest('[data-epg-step]'), next = node.nextElementSibling || node.previousElementSibling;
        node.remove(); renumber(); changed();
        (next?.querySelector('[name="etape"]') || root.querySelector('[data-epg-action="add-step"]')).focus();
      } else if (action === 'add-consigne') {
        const step = target.closest('[data-epg-step]'), items = step.querySelector('.edition-programme-consigne-list ul');
        if (items.children.length >= MAX_CONSIGNES) return;
        items.insertAdjacentHTML('beforeend', consigneField({id:'', texte:''}, [...steps].indexOf(step), items.children.length));
        renumber(); changed();
        items.lastElementChild.querySelector('input').focus();
      } else if (action === 'remove-consigne') {
        const item = target.closest('[data-epg-consigne]'), step = item.closest('[data-epg-step]'), next = item.nextElementSibling || item.previousElementSibling;
        item.remove(); renumber(); changed();
        (next?.querySelector('input') || step.querySelector('[data-epg-action="add-consigne"]')).focus();
      }
    });
    renumber();
    return {root, values, validate, showError, lock, dirty: () => dirty};
  }

  function mount(host, initial, options={}) {
    let record = initial, data = null, error = '', loading = available(initial), saving = false, editing = false, conflict = false, destroyed = false, generation = 0, draft = null;
    const api = () => options.data || window.TriplanNextEditions;
    const id = () => Number(record.id);
    const editable = () => record.canEdit === true && !record.readOnly && !record.trashed;
    const stampOf = value => JSON.stringify(value?.revisions?.[value?.id] ?? null);
    const dirty = () => editing && !!draft?.dirty();
    const confirm = (title, message) => options.confirm?.(title, message) ?? Promise.resolve(window.confirm(title));
    let seen = stampOf(initial);
    host.classList.add('edition-programme');
    host.innerHTML = '<div class="card-heading"><h3 id="edition-programme-'+id()+'">Programme terrain</h3><span class="edition-programme-heading" data-epg-heading></span></div><div data-epg-body></div><p class="edition-programme-feedback" data-epg-feedback role="status" aria-live="polite" hidden></p>';
    host.setAttribute('aria-labelledby', 'edition-programme-'+id());
    const body = host.querySelector('[data-epg-body]'), feedback = host.querySelector('[data-epg-feedback]');
    function say(text, tone='') { feedback.textContent = text; feedback.hidden = !text; feedback.dataset.tone = tone; }
    const inherited = () => data?.source === 'destination';

    // ── read view ────────────────────────────────────────────────────────────
    function consigneItem(item) {
      const by = [item.fait_par, item.fait_at ? stamp(item.fait_at) : ''].filter(Boolean).join(' · ');
      return '<li class="edition-programme-consigne'+(item.fait ? ' is-done' : '')+'">'+icon(item.fait ? 'circle-check' : 'circle')
        +'<span><span class="sr-only">'+(item.fait ? 'Fait : ' : 'À faire : ')+'</span>'+esc(item.texte)+(item.fait && by ? '<small>'+esc(by)+'</small>' : '')+'</span></li>';
    }
    /** Where the steps come from (#1057), with the action that changes it. */
    function origin() {
      if (inherited()) return '<div class="edition-programme-source"><span>'+icon('map-location-dot')+'Programme de la destination</span>'
        +(editable() ? '<button type="button" class="button soft compact" data-epg-action="customise">'+icon('pen')+'Personnaliser pour cette édition</button>' : '')+'</div>';
      if (data.source === 'edition' && data.destination_template) return '<div class="edition-programme-source"><span>'+icon('pen-to-square')+'Programme propre à cette édition</span>'
        +(editable() ? '<button type="button" class="button soft compact" data-epg-action="inherit">'+icon('rotate-left')+'Reprendre le programme de la destination</button>' : '')+'</div>';
      return '';
    }
    function readView() {
      const steps = data.steps || [];
      if (!steps.length) return '<p class="edition-section-state">Aucune étape. Ajoutez les étapes du voyage et les consignes de l’accompagnateur.</p>'
        +(editable() ? '<button type="button" class="button soft compact" data-epg-action="edit">'+icon('plus')+'Ajouter le programme</button>' : '');
      const days = [];
      for (const step of steps) { const last = days.at(-1); if (last && last.jour === step.jour) last.steps.push(step); else days.push({jour:step.jour, steps:[step]}); }
      return origin()+days.map(day => '<section class="edition-programme-day"><h4>'+esc(dayLabel(day.jour, data.date_depart))+'</h4><ol>'+day.steps.map(step => {
        const maps = webHref(step.lien_maps);
        return '<li class="edition-programme-step"><span class="edition-programme-time">'+esc(step.heure || '—')+'</span><div class="edition-programme-main"><strong>'+esc(step.etape)+'</strong>'
          +(step.remarque ? '<small>'+esc(step.remarque)+'</small>' : '')
          +((step.consignes || []).length ? '<ul class="edition-programme-consignes" aria-label="Consignes">'+step.consignes.map(consigneItem).join('')+'</ul>' : '')+'</div>'
          +(maps ? '<a class="icon-button" href="'+esc(maps)+'" target="_blank" rel="noopener noreferrer" aria-label="Ouvrir dans Maps : '+esc(step.etape)+' (nouvel onglet)" title="Ouvrir dans Maps">'+icon('map-location-dot')+'</a>' : '')+'</li>';
      }).join('')+'</ol></section>').join('');
    }

    // ── edit view ────────────────────────────────────────────────────────────
    function editView() {
      return '<form class="edition-programme-form" data-epg-form novalidate><p class="field-hint">'+(inherited() ? 'Une fois enregistré, ce programme remplace celui de la destination pour cette édition. ' : '')+'Jour 1 = jour du départ. L’accompagnateur coche les consignes dans l’application terrain.</p>'
        +'<div data-epg-editor></div>'
        +'<div class="edition-inline-actions"><button type="button" class="button" data-epg-action="reload" hidden>Relire le programme</button><button type="button" class="button" data-epg-action="cancel">Annuler</button><button type="submit" class="button primary">Enregistrer</button></div></form>';
    }

    // ── state ────────────────────────────────────────────────────────────────
    function heading() {
      const count = data ? consigneCount(data.steps || []) : {all:0, done:0};
      return (count.all ? '<span class="badge" title="Consignes cochées dans l’application terrain">'+count.done+' / '+count.all+' consignes faites</span>' : '')
        +(data && !editing && editable() && !inherited() && (data.steps || []).length ? '<button type="button" class="icon-button" data-epg-action="edit" aria-label="Modifier le programme terrain" title="Modifier le programme">'+icon('pen')+'</button>' : '');
    }
    function focusTitle() { if (!host.contains(document.activeElement)) { const title = host.querySelector('h3'); title.tabIndex = -1; title.focus({preventScroll:true}); } }
    function render({focus=''}={}) {
      if (destroyed) return;
      host.hidden = !available(record); if (host.hidden) return;
      host.setAttribute('aria-busy', String(loading || saving));
      if (editing) { host.querySelector('[data-epg-heading]').innerHTML = heading(); return; }
      // A background reload (record saved elsewhere, heartbeat) must not drop keyboard focus.
      const active = host.contains(document.activeElement) ? document.activeElement : null, links = [...host.querySelectorAll('a[href]')];
      if (!focus && active?.dataset.epgAction) focus = '[data-epg-action="'+active.dataset.epgAction+'"]';
      const link = focus ? -1 : links.indexOf(active);
      host.querySelector('[data-epg-heading]').innerHTML = heading();
      body.innerHTML = data ? readView() : loading
        ? '<div class="edition-pool-loading" role="status"><span class="sr-only">Chargement du programme…</span><span class="skeleton-bar" aria-hidden="true"></span><span class="skeleton-bar" aria-hidden="true"></span></div>'
        : '<p class="field-hint" role="alert">'+esc(error || 'Programme indisponible.')+'</p><button type="button" class="button soft compact" data-epg-action="retry">'+icon('rotate')+'Réessayer</button>';
      if (focus) host.querySelector(focus)?.focus({preventScroll:true});
      else if (link >= 0) host.querySelectorAll('a[href]')[link]?.focus({preventScroll:true});
    }
    async function load({quiet=false}={}) {
      if (destroyed || !available(record) || saving || editing) return;
      const ticket = ++generation; loading = !data; if (!quiet) error = '';
      render();
      try {
        const result = await api().programmeContext(id());
        if (destroyed || ticket !== generation || editing) return;
        if (!Array.isArray(result?.steps) || typeof result.version !== 'string') throw Error('Le programme reçu est incomplet.');
        data = result; error = '';
      } catch (failure) {
        if (destroyed || ticket !== generation) return;
        if (quiet && data) say(failure.message, 'error'); else error = failure.message;
      } finally {
        if (ticket === generation) loading = false;
        if (!editing) render();
      }
    }
    /** Opens the editor; an inherited programme opens prefilled with the destination's steps and ids. */
    function startEdit() {
      if (!data || !editable() || saving) return;
      editing = true; conflict = false; say(''); ++generation;
      const steps = (data.steps || []).length ? data.steps : [{id:'', jour:'1', heure:'', etape:'', consignes:[]}];
      host.querySelector('[data-epg-heading]').innerHTML = heading();
      draft = editor({steps, start:data.date_depart, onChange:() => options.onChange?.()});
      body.innerHTML = editView(); body.querySelector('[data-epg-editor]').replaceWith(draft.root);
      body.querySelector('[data-epg-step] input')?.focus();
      options.onChange?.();
    }
    async function stopEdit({force=false, focus=true}={}) {
      if (!editing || saving) return;
      if (dirty() && !force && !await confirm('Abandonner les modifications du programme ?', 'Les étapes et consignes modifiées ne seront pas enregistrées.')) return;
      editing = false; draft = null; conflict = false; options.onChange?.();
      render({focus:focus ? '[data-epg-action="edit"],[data-epg-action="customise"]' : ''});
      if (focus) focusTitle();
    }
    function lock(value) {
      saving = value; host.setAttribute('aria-busy', String(value));
      host.querySelectorAll('[data-epg-form] :is(input,button)').forEach(node => { node.disabled = value; });
      draft?.lock(value);
      if (!value) { const submit = host.querySelector('[data-epg-form] [type="submit"]'); if (submit) submit.disabled = conflict; }
    }
    /**
     * Sends the steps through the edition lease. Field entries move the edition's revision during a trip,
     * which leaves the record « stale » (heartbeat) or refuses the claim (save). The programme version still
     * guards the steps, so reload the record lease and send once more. null: the block was destroyed.
     */
    async function send(steps, version) {
      const run = () => options.guardedAction(claims => api().saveProgramme(id(), steps, {version, claims}));
      const stale = () => options.getSession?.()?.state === 'stale';
      const canReload = typeof options.refresh === 'function';
      if (canReload && stale()) { await options.refresh(); if (destroyed) return null; }
      try { return await run(); }
      catch (failure) {
        if (!(failure.code === 'record_presence_conflict' || stale()) || failure.saved || !canReload || destroyed) throw failure;
        await options.refresh();
        if (destroyed) return null;
        return await run();
      }
    }
    const saved = context => context?.source === 'destination'
      ? 'Programme de la destination repris. Les téléphones le reçoivent à la prochaine connexion.'
      : 'Programme enregistré. Les téléphones le reçoivent à la prochaine connexion.';
    async function save() {
      if (!editing || saving || conflict || !draft.validate()) return;
      if (typeof options.guardedAction !== 'function') { say('Cette fiche ne peut pas être modifiée.', 'error'); return; }
      const steps = draft.values(), version = data.version;
      lock(true); options.onChange?.();
      try {
        const result = await send(steps, version);
        if (destroyed) return;
        data = result?.context || data; saving = false; editing = false; draft = null; options.onChange?.();
        render({focus:'[data-epg-action="edit"],[data-epg-action="customise"]'}); focusTitle(); say(saved(data), 'success');
      } catch (failure) {
        if (destroyed) return;
        conflict = failure.status === 409 || !!failure.saved || !!failure.uncertain;
        draft.showError(failure.saved || failure.uncertain ? 'Le résultat n’est pas confirmé. Relisez le programme avant toute nouvelle modification.' : failure.message);
        const reload = host.querySelector('[data-epg-action="reload"]'); if (reload) reload.hidden = !conflict;
      } finally {
        if (!destroyed && editing) { lock(false); if (!host.contains(document.activeElement)) host.querySelector('[data-epg-action="reload"]:not([hidden]), [data-epg-form] [type="submit"]:not(:disabled)')?.focus({preventScroll:true}); }
        else saving = false;
        options.onChange?.();
      }
    }
    /** « Reprendre le programme de la destination » (#1057): an empty programme follows the destination again. */
    async function inherit() {
      if (!data || editing || saving || !editable() || data.source !== 'edition' || !data.destination_template) return;
      if (typeof options.guardedAction !== 'function') { say('Cette fiche ne peut pas être modifiée.', 'error'); return; }
      if (!await confirm('Reprendre le programme de la destination ?', 'Les étapes propres à cette édition seront retirées. Les consignes de la destination déjà cochées le restent.')) return;
      if (destroyed || editing || saving || !editable()) return;
      const version = data.version;
      saving = true; say(''); render(); options.onChange?.();
      let uncertain = false;
      try {
        const result = await send([], version);
        if (destroyed) return;
        data = result?.context || data; say(saved(data), 'success');
      } catch (failure) {
        if (destroyed) return;
        uncertain = failure.status === 409 || !!failure.saved || !!failure.uncertain;
        say(failure.saved || failure.uncertain ? 'Le résultat n’est pas confirmé. Relisez le programme avant toute nouvelle modification.' : failure.message, 'error');
      } finally {
        if (!destroyed) {
          saving = false; render({focus:'[data-epg-action="customise"],[data-epg-action="inherit"]'}); focusTitle(); options.onChange?.();
          // The stored programme is unknown or changed: show what the server has now.
          if (uncertain) void load({quiet:true});
        }
      }
    }
    async function reread() {
      if (dirty() && !await (options.confirm?.('Relire le programme ?', 'Vos modifications seront remplacées par le programme enregistré.') ?? Promise.resolve(true))) return;
      editing = false; draft = null; conflict = false; data = null; loading = true; options.onChange?.();
      await load();
      host.querySelector('[data-epg-action="edit"],[data-epg-action="customise"]')?.focus({preventScroll:true});
    }

    host.addEventListener('submit', event => { if (event.target.matches('[data-epg-form]')) { event.preventDefault(); void save(); } });
    host.addEventListener('click', event => {
      const target = event.target.closest('[data-epg-action]'); if (!target || target.disabled || !host.contains(target)) return;
      const action = target.dataset.epgAction;
      if (action === 'retry') { say(''); void load(); }
      else if (action === 'edit' || action === 'customise') startEdit();
      else if (action === 'inherit') void inherit();
      else if (action === 'cancel') void stopEdit();
      else if (action === 'reload') void reread();
    });
    render(); void load();
    return {
      sync(next) {
        record = next;
        const changed = stampOf(next) !== seen; seen = stampOf(next);
        if (editing && !editable()) { say('Reprenez la main sur la fiche pour enregistrer le programme.', 'error'); return; }
        if (available(record) && !editing && (!data && !loading && !error || changed && data)) void load({quiet:!!data}); else if (!editing) render();
      },
      refresh: () => editing ? Promise.resolve() : load({quiet:true}),
      busy: () => saving,
      hasDraft: () => dirty(),
      destroy() { destroyed = true; ++generation; return true; },
    };
  }
  window.TriplanNextEditionProgramme = {mount, editor};
})();
