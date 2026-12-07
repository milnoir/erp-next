/* Contact duplicates in CRM Next (#637). The classic « Doublons potentiels » list, its field-by-field merge
   and its dissociation, over the unchanged merge_contact_duplicate and unlink_contact_duplicate endpoints
   (ContactDuplicateHistory::panelAction). RecordPresence guards both contacts: the open contact's lease
   rides on the record action, and the duplicate's only when this window holds it. */
(() => {
  'use strict';
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon = name => '<i class="fa-solid fa-'+name+'" aria-hidden="true"></i>';
  // The classic merge fields (contact-drawer.js), in its order, with this workspace's labels.
  const FIELDS = [['first_name','Prénom'],['last_name','Nom'],['email','Email'],['status','Statut'],['phone','Téléphone'],['country_code','Pays'],
    ['gender','Genre'],['birthday','Date de naissance'],['cin','CIN'],['city','Ville'],['address','Adresse'],['zip_code','Code postal'],['utm_src','Source'],
    ['notes','Préférences'],['inside_notes','Note commerciale'],['blacklist','Liste noire'],['blacklist_reason','Motif de mise en liste noire']];
  const GENDERS = {m:'Homme',h:'Homme',male:'Homme',homme:'Homme',f:'Femme',female:'Femme',femme:'Femme'};
  // The server answers in unaccented French; the notices use the workspace's wording.
  const MESSAGES = {merge_contact_duplicate:'Contacts fusionnés.', unlink_contact_duplicate:'Ce doublon ne sera plus proposé.'};
  const value = (contact, key) => key === 'address' ? contact?.address || contact?.adress || '' : contact?.[key] ?? '';
  const filled = (key, raw) => key === 'blacklist' ? !!raw : String(raw ?? '').trim() !== '';
  // Genders are stored as « M », « male » or « Homme »: the same person must not look like a conflict.
  const normal = (key, raw) => { const text = String(raw ?? '').trim().toLowerCase(); return key === 'blacklist' ? (raw ? '1' : '0') : key === 'gender' ? GENDERS[text] || text : text; };
  function shown(key, contact) {
    const raw = value(contact, key), text = String(raw ?? '').trim();
    if (key === 'email' && contact?.email_not_owner) return text+' — non-propriétaire de cet email';
    if (key === 'status') return String(contact?.status_label || text).trim() || 'Non renseigné';
    if (key === 'blacklist') return raw ? 'Oui' : 'Non';
    if (key === 'gender') return GENDERS[text.toLowerCase()] || text || 'Non renseigné';
    return text || 'Non renseigné';
  }
  // As the classic builder: only fields filled on both sides with different values need a choice.
  // The server fills the current contact's empty fields from the duplicate by itself.
  function conflicts(current, duplicate) {
    return FIELDS.filter(([key]) => {
      const left = value(current, key), right = value(duplicate, key);
      if (!filled(key, left) || !filled(key, right)) return false;
      return normal(key, left) !== normal(key, right) || key === 'email' && !!current?.email_not_owner !== !!duplicate?.email_not_owner;
    }).map(([key, label]) => ({key, label, current:shown(key, current), duplicate:shown(key, duplicate)}));
  }
  const fullName = contact => [contact?.first_name, contact?.last_name].map(part => String(part ?? '').trim()).filter(Boolean).join(' ');
  const number = count => Number(count || 0).toLocaleString('fr-FR');
  const plural = (count, word) => number(count)+' '+word+(Number(count) > 1 ? 's' : '');
  const score = match => Number(match) > 0 ? Number(match).toLocaleString('fr-FR', {maximumFractionDigits:0})+' %' : 'Détecté';
  const FOCUS = ['data-duplicate-open','data-duplicate-merge','data-duplicate-unlink','data-merge-submit'];
  let sequence = 0;

  function mount(host, initial, options={}) {
    const uid = ++sequence, picks = new Map();
    const request = (...args) => (options.request || window.TriplanNextActions.request)(...args);
    let record = initial, items = Array.isArray(initial.duplicates) ? initial.duplicates : null, working = '', expanded = 0, destroyed = false, markup = '';
    // Merged or dissociated duplicates stay out of a list re-read before the history answers again.
    const handled = new Set();
    const accept = list => {
      for (const id of [...handled]) if (!list.some(entry => Number(entry.id) === id)) handled.delete(id);
      return list.filter(entry => !handled.has(Number(entry.id)));
    };
    host.classList.add('duplicates-card');
    host.innerHTML = '<div class="card-heading"><h3>Doublons possibles</h3><span class="count" data-duplicates-count></span></div>'
      +'<p class="duplicates-feedback" data-duplicates-feedback role="status" aria-live="polite" hidden></p><ul class="duplicates-list" data-duplicates-list></ul>';
    const feedback = host.querySelector('[data-duplicates-feedback]'), list = host.querySelector('[data-duplicates-list]');
    const say = (text, tone='') => { feedback.textContent = text; feedback.hidden = !text; feedback.dataset.tone = tone; if (text && tone === 'error') feedback.scrollIntoView?.({block:'nearest'}); };
    const manage = () => window.TriplanNextConfig?.canManageRecords === true;
    const locked = () => !!working || !!record.readOnly;
    const current = () => record.raw || {};
    const nameOf = entry => fullName(entry) || 'Contact #'+Number(entry.id);
    const find = id => (items || []).find(entry => Number(entry.id) === id);

    function option(field, id, pick, side, label, text) {
      return '<label class="merge-option"><input type="radio" name="duplicate-merge-'+uid+'-'+id+'-'+field.key+'" value="'+side+'" data-merge-field="'+field.key+'" data-merge-duplicate="'+id+'"'
        +(pick === side ? ' checked' : '')+(working ? ' disabled' : '')+'><span><small>'+label+'</small><strong>'+esc(text)+'</strong></span></label>';
    }
    function builder(entry) {
      const id = Number(entry.id), fields = conflicts(current(), entry), chosen = picks.get(id) || {};
      const side = (label, name, count, points) => '<div class="merge-side"><small>'+label+'</small><strong>'+esc(name)+'</strong><span>'+esc(plural(count, 'réservation'))+' · '+esc(number(points))+' pts</span></div>';
      const body = fields.length
        ? '<p class="field-hint">Choisissez la valeur à garder pour chaque champ.</p>'+fields.map(field => '<fieldset class="merge-field"><legend>'+esc(field.label)+'</legend><div class="merge-choices">'
          +option(field, id, chosen[field.key] === 'source' ? 'source' : 'target', 'target', 'Fiche actuelle', field.current)
          +option(field, id, chosen[field.key] === 'source' ? 'source' : 'target', 'source', 'Doublon', field.duplicate)+'</div></fieldset>').join('')
        : '<p class="field-hint">Aucun conflit à arbitrer. La fiche actuelle est gardée et récupère les informations manquantes du doublon.</p>';
      const hint = record.readOnly && !working ? '<p class="field-hint merge-locked">Enregistrez ou reprenez la main sur cette fiche pour fusionner.</p>' : '';
      return '<div class="merge-builder" id="duplicate-merge-'+uid+'-'+id+'" role="group" aria-label="Fusion avec '+esc(nameOf(entry))+'">'
        +'<div class="merge-summary">'+side('Fiche actuelle', fullName(current()) || record.name || 'Contact #'+Number(record.id), record.leadCount ?? current().lead_count, record.rewardPoints ?? current().reward_points)
        +side('Doublon', nameOf(entry), entry.lead_count, entry.reward_points)+'</div>'+body+hint
        +'<div class="merge-actions"><button type="button" class="button quiet compact" data-merge-cancel>Fermer</button><button type="button" class="button primary compact" data-merge-submit="'+id+'"'+(locked() ? ' disabled' : '')+'>'
        +icon('code-merge')+(working === 'merge:'+id ? 'Fusion…' : 'Fusionner les contacts')+'</button></div></div>';
    }
    function item(entry) {
      const id = Number(entry.id), open = expanded === id;
      const meta = [entry.status_label, entry.email, entry.phone, entry.city].map(part => String(part ?? '').trim()).filter(Boolean);
      const facts = [plural(entry.lead_count, 'réservation'), entry.last_lead_date ? 'dernière le '+entry.last_lead_date : '', number(entry.reward_points)+' pts'].filter(Boolean);
      const actions = !manage() ? '' : '<div class="duplicate-actions"><button type="button" class="button soft compact" data-duplicate-merge="'+id+'" aria-expanded="'+open+'" aria-controls="duplicate-merge-'+uid+'-'+id+'"'+(working ? ' disabled' : '')+'>'+icon('code-merge')+'Fusionner</button>'
        +'<button type="button" class="button quiet compact" data-duplicate-unlink="'+id+'"'+(locked() ? ' disabled' : '')+'>'+icon('link-slash')+(working === 'unlink:'+id ? 'Dissociation…' : 'Dissocier')+'</button></div>';
      return '<li class="duplicate-item'+(open ? ' is-open' : '')+'"><div class="duplicate-head"><div class="duplicate-who"><button type="button" class="duplicate-name" data-duplicate-open="'+id+'" title="Ouvrir le contact #'+id+'">'+esc(nameOf(entry))+'</button><span class="duplicate-id">#'+id+'</span>'
        +'<span class="duplicate-score" title="Similarité">'+esc(score(entry.match_score))+'</span></div>'+actions+'</div>'
        +(meta.length ? '<small>'+meta.map(esc).join(' · ')+'</small>' : '')+'<small>'+facts.map(esc).join(' · ')+'</small>'+(open ? builder(entry) : '')+'</li>';
    }
    function focusKey(element) {
      const name = FOCUS.find(attribute => element.hasAttribute(attribute));
      if (name) return '['+name+'="'+element.getAttribute(name)+'"]';
      if (element.hasAttribute('data-merge-cancel')) return '[data-merge-cancel]';
      return element.matches('input[data-merge-field]') ? 'input[name="'+element.name+'"][value="'+element.value+'"]' : '';
    }
    function render() {
      if (destroyed) return;
      const rows = items || [];
      if (expanded && !find(expanded)) expanded = 0;
      host.hidden = !rows.length;
      host.setAttribute('aria-busy', String(!!working));
      const next = rows.map(item).join('');
      if (next === markup) return;
      const active = host.contains(document.activeElement) ? focusKey(document.activeElement) : '';
      markup = next;
      host.querySelector('[data-duplicates-count]').textContent = rows.length ? String(rows.length) : '';
      list.innerHTML = next;
      if (active) host.querySelector(active+':not(:disabled)')?.focus({preventScroll:true});
    }
    async function run(id, kind, action, guard) {
      if (typeof options.guardedAction !== 'function') { say('Cette fiche ne peut pas être modifiée.', 'error'); return; }
      const values = {contact_id:Number(record.id), duplicate_id:id};
      if (kind === 'merge') values.choices = JSON.stringify(Object.fromEntries(conflicts(current(), find(id)).map(field => [field.key, (picks.get(id) || {})[field.key] === 'source' ? 'source' : 'target'])));
      working = kind+':'+id; say(''); render(); options.onChange?.();
      const settled = async result => {
        handled.add(id); items = (items || []).filter(entry => Number(entry.id) !== id); picks.delete(id); if (expanded === id) expanded = 0;
        await options.onDuplicatesChanged?.({removed:kind === 'merge' ? Number(result?.removed_contact_id || id) : 0});
      };
      try {
        const result = await options.guardedAction(async claims => {
          // A duplicate open in another tab of this window lends its lease; anyone else's lease refuses the write.
          const held = guard.open ? await window.TriplanNextEditor?.claims?.() : null;
          return request(action, values, held?.[id] ? {...claims, [id]:held[id]} : claims);
        }, {refresh:true});
        if (destroyed) return;
        options.notify?.(MESSAGES[action]);
        await settled(result);
      } catch (failure) {
        if (destroyed) return;
        if (failure.saved) await settled(null).catch(() => {});
        say(failure.message || 'Action impossible.', 'error');
      } finally {
        working = ''; if (!destroyed) { render(); options.onChange?.(); }
      }
    }
    async function merge(id) {
      const entry = find(id);
      if (!entry || locked() || destroyed || !manage()) return;
      const guard = options.duplicateGuard?.(id, {leads:true}) || {};
      if (guard.blocked) { say(guard.blocked, 'error'); return; }
      const chosen = picks.get(id) || {}, kept = conflicts(current(), entry).filter(field => chosen[field.key] === 'source').map(field => field.label);
      const accepted = await (window.CrmConfirm?.open({title:'Fusionner ces deux contacts ?',
        message:'Les valeurs choisies sont gardées et les champs vides sont complétés par le doublon. Ses réservations, ses points et ses coordonnées passent sur cette fiche, puis il va à la corbeille.',
        details:[{label:'Fiche gardée', value:'#'+Number(record.id)+' '+(fullName(current()) || record.name || '')}, {label:'Doublon', value:'#'+id+' '+nameOf(entry)}, {label:'Choix du doublon', value:kept.join(', ') || 'Aucun'}],
        confirmLabel:'Fusionner', danger:true}) ?? Promise.resolve(false));
      if (accepted && !destroyed && find(id) && !locked()) await run(id, 'merge', 'merge_contact_duplicate', guard);
    }
    async function unlink(id) {
      const entry = find(id);
      if (!entry || locked() || destroyed || !manage()) return;
      const guard = options.duplicateGuard?.(id, {leads:false}) || {};
      if (guard.blocked) { say(guard.blocked, 'error'); return; }
      const accepted = await (window.CrmConfirm?.open({title:'Dissocier ce doublon ?', message:'Il ne sera plus proposé dans les prochaines détections. Les deux fiches restent inchangées.',
        details:[{label:'Doublon', value:'#'+id+' '+nameOf(entry)}], confirmLabel:'Dissocier'}) ?? Promise.resolve(false));
      if (accepted && !destroyed && find(id) && !locked()) await run(id, 'unlink', 'unlink_contact_duplicate', guard);
    }
    host.addEventListener('click', event => {
      const button = event.target.closest('button');
      if (!button || button.disabled || !host.contains(button)) return;
      if (button.dataset.duplicateOpen) { options.openContact?.(Number(button.dataset.duplicateOpen)); return; }
      if (button.dataset.duplicateMerge) {
        const id = Number(button.dataset.duplicateMerge);
        expanded = expanded === id ? 0 : id; say(''); render();
        if (expanded) host.querySelector('#duplicate-merge-'+uid+'-'+id)?.scrollIntoView?.({block:'nearest'});
        return;
      }
      if (button.hasAttribute('data-merge-cancel')) { const id = expanded; expanded = 0; render(); host.querySelector('[data-duplicate-merge="'+id+'"]')?.focus({preventScroll:true}); return; }
      if (button.dataset.mergeSubmit) { void merge(Number(button.dataset.mergeSubmit)); return; }
      if (button.dataset.duplicateUnlink) void unlink(Number(button.dataset.duplicateUnlink));
    });
    // A choice is already shown by its radio; the next render rebuilds it from the same state.
    host.addEventListener('change', event => {
      const input = event.target.closest('input[data-merge-field]');
      if (!input) return;
      const id = Number(input.dataset.mergeDuplicate);
      picks.set(id, {...(picks.get(id) || {}), [input.dataset.mergeField]:input.value === 'source' ? 'source' : 'target'});
    });
    render();
    return {
      // A record re-read drops the history until it loads again: keep the last list meanwhile.
      sync(next) { record = next; if (Array.isArray(next.duplicates)) items = accept(next.duplicates); render(); },
      busy: () => !!working,
      hasDraft: () => false,
      destroy() { destroyed = true; return true; },
    };
  }
  window.TriplanNextContactDuplicates = {mount, conflicts};
})();
