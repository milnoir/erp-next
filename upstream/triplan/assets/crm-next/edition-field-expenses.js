/* Edition « Dépenses terrain » in CRM Next (#835): what the accompagnateur spent during the trip, each
   expense with its category, provider, receipt, who and when; cancelled ones with their reason. The total
   per category is compared with the organiser's budget, which the office sets here through the edition
   lease; phones receive it as an office change. The amount spent is the server's. Field entries move the
   edition's revision, so the block reloads with the workspace heartbeat, never a timer of its own. Styles
   are the field cash block's (#833). */
(() => {
  'use strict';
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon = name => '<i class="fa-solid fa-'+name+'" aria-hidden="true"></i>';
  const SHOWN = 8, MAX_BUDGET = 10000000;
  const CATEGORIES = {hebergement:'Hébergement', restauration:'Restauration', transport:'Transport', pourboires:'Pourboires', activites:'Activités', autre:'Charges extra'};
  const money = value => Number(value || 0).toLocaleString('fr-FR', {maximumFractionDigits:2})+' MAD';
  const stamp = value => { const date = new Date(value); return value && !Number.isNaN(date.getTime()) ? date.toLocaleString('fr-FR', {day:'2-digit', month:'2-digit', hour:'2-digit', minute:'2-digit'}) : ''; };
  const webHref = value => { try { const url = new URL(String(value || '')); return ['http:','https:'].includes(url.protocol) ? url.href : ''; } catch { return ''; } };
  /** « 15000 », « 15 000 » or « 15000,50 » → 15000, 15000.5; empty → 0 (no budget); anything else → NaN. */
  const parseBudget = value => { const text = String(value ?? '').replace(/[\s\u00a0\u202f]/g, '').replace(',', '.'); return text === '' ? 0 : /^\d{1,8}(\.\d{1,2})?$/.test(text) ? Number(text) : NaN; };
  const available = record => Number(record?.id) > 0 && !record.trashed && window.TriplanNextConfig?.fieldProgramme === true;

  function mount(host, initial, options={}) {
    let record = initial, data = null, error = '', loading = available(initial), destroyed = false, generation = 0, showAll = false;
    let editing = false, saving = false, conflict = false, draft = '';
    const api = () => options.data || window.TriplanNextEditions;
    const id = () => Number(record.id);
    const editable = () => record.canEdit === true && !record.readOnly && !record.trashed;
    const stampOf = value => JSON.stringify(value?.revisions?.[value?.id] ?? null);
    let seen = stampOf(initial);
    host.classList.add('edition-cash', 'edition-expenses');
    host.innerHTML = '<div class="card-heading"><h3 id="edition-expenses-'+id()+'">Dépenses terrain</h3></div><div data-eex-body></div><p class="edition-expenses-feedback" data-eex-feedback role="status" aria-live="polite" hidden></p>';
    host.setAttribute('aria-labelledby', 'edition-expenses-'+id());
    host.hidden = !available(record);
    const body = host.querySelector('[data-eex-body]'), feedback = host.querySelector('[data-eex-feedback]');
    function say(text, tone='') { feedback.textContent = text; feedback.hidden = !text; feedback.dataset.tone = tone; }

    function receipt(row) {
      const href = webHref(row.recu?.url), thumb = webHref(row.recu?.miniature) || href;
      if (!href) return row.annule ? '' : '<small class="edition-expense-missing">Sans reçu</small>';
      return '<a class="edition-expense-receipt" href="'+esc(href)+'" target="_blank" rel="noopener noreferrer" aria-label="'+esc('Reçu : '+row.libelle+' (nouvel onglet)')+'"><img src="'+esc(thumb)+'" alt="" width="40" height="40" loading="lazy"><span>Reçu</span></a>';
    }
    function entry(row) {
      const meta = [CATEGORIES[row.categorie] || 'Autre', row.prestataire, row.par, stamp(row.recorded_at)].filter(Boolean).join(' · ');
      const cancelled = row.annule ? [row.raison, row.annule_par, stamp(row.annule_at)].filter(Boolean).join(' · ') : '';
      return '<li class="edition-cash-entry'+(row.annule ? ' is-void' : '')+'"><div class="edition-cash-line"><strong>'+(row.annule ? '<span class="sr-only">Annulée : </span>' : '')+esc(row.libelle)+'</strong><span class="edition-cash-amount">'+esc(money(row.montant))+'</span></div>'
        +'<small>'+esc(meta)+'</small>'+(row.note ? '<small>'+esc(row.note)+'</small>' : '')
        +(row.annule ? '<small class="edition-cash-void">'+icon('ban')+'<span>Annulée'+(cancelled ? ' : '+esc(cancelled) : '')+'</span></small>' : '')
        +receipt(row)+'</li>';
    }
    function budgetFact(totals) {
      if (editing) return '<div class="edition-expense-budget-edit"><dt><label for="edition-budget-'+id()+'">Budget (MAD)</label></dt><dd><form class="edition-expense-budget-form" data-eex-form novalidate>'
        +'<input id="edition-budget-'+id()+'" name="budget" type="text" inputmode="decimal" autocomplete="off" value="'+esc(draft)+'" aria-describedby="edition-budget-hint-'+id()+'"'+(saving ? ' disabled' : '')+'>'
        +'<button type="submit" class="button compact primary"'+(saving || conflict ? ' disabled' : '')+'>'+(saving ? 'Enregistrement…' : 'Enregistrer')+'</button><button type="button" class="button compact soft" data-eex-action="cancel"'+(saving ? ' disabled' : '')+'>Annuler</button>'
        +(conflict ? '<button type="button" class="button compact soft" data-eex-action="reload">Relire</button>' : '')
        +'<small id="edition-budget-hint-'+id()+'">Vide : pas de budget. Les téléphones le reçoivent à la prochaine connexion.</small><small class="edition-expense-error" data-eex-error role="alert" hidden></small></form></dd></div>';
      const budget = Number(totals.budget || 0);
      return '<div><dt>Budget</dt><dd>'+(budget > 0 ? esc(money(budget)) : 'Non fixé')+(editable() ? ' <button type="button" class="text-button" data-eex-action="edit" aria-label="Modifier le budget des dépenses">Modifier</button>' : '')+'</dd></div>';
    }
    function view() {
      const totals = data.totaux || {}, rows = data.depenses || [], categories = data.categories || [], budget = Number(totals.budget || 0), left = totals.reste;
      const facts = '<dl class="workspace-facts edition-cash-facts"><div><dt>Dépensé</dt><dd>'+esc(money(totals.depense))+'</dd></div>'+budgetFact(totals)
        +(budget > 0 ? '<div><dt>'+(Number(left) < 0 ? 'Dépassement' : 'Reste')+'</dt><dd'+(Number(left) < 0 ? ' class="is-due"' : '')+'>'+esc(money(Math.abs(Number(left || 0))))+'</dd></div>' : '')
        +'<div><dt>Sans reçu</dt><dd>'+Number(totals.sans_recu || 0)+' / '+Number(totals.nombre || 0)+'</dd></div></dl>';
      if (!rows.length) return facts+'<p class="edition-section-state">Aucune dépense notée sur le terrain.</p>';
      const kinds = categories.length
        ? '<h4 class="edition-cash-title">Par catégorie</h4><ul class="edition-cash-owing">'+categories.map(row => '<li><span>'+esc(row.libelle || CATEGORIES[row.categorie] || row.categorie)+'</span><span class="edition-cash-amount">'+Number(row.nombre || 0)+' · '+esc(money(row.montant))+'</span></li>').join('')+'</ul>'
        : '';
      const shown = showAll ? rows : rows.slice(0, SHOWN);
      const list = '<h4 class="edition-cash-title">Dépenses <span class="count">'+rows.length+'</span></h4><ul class="edition-cash-entries" id="edition-expenses-list-'+id()+'">'+shown.map(entry).join('')+'</ul>'
        +(rows.length > SHOWN ? '<button type="button" class="text-button" data-eex-action="more" aria-expanded="'+showAll+'" aria-controls="edition-expenses-list-'+id()+'">'+(showAll ? 'Réduire' : 'Voir les '+rows.length+' dépenses')+'</button>' : '');
      return facts+kinds+list;
    }
    function render(focus='') {
      const active = focus || (host.contains(document.activeElement) ? (document.activeElement.dataset.eexAction ? '[data-eex-action="'+document.activeElement.dataset.eexAction+'"]' : document.activeElement.name === 'budget' ? '[name="budget"]' : '') : '');
      if (!data && loading) body.innerHTML = '<p class="edition-section-state" role="status">Chargement des dépenses…</p>';
      else if (!data && error) body.innerHTML = '<p class="edition-section-state">'+esc(error)+'</p><button type="button" class="button soft compact" data-eex-action="retry">Réessayer</button>';
      else if (data) body.innerHTML = view();
      else body.innerHTML = '';
      if (active) host.querySelector(active)?.focus({preventScroll:true});
    }
    async function load({quiet=false}={}) {
      if (!available(record)) return;
      const run = ++generation; loading = true; if (!quiet) render();
      try { const result = await api().fieldExpenses(id()); if (destroyed || run !== generation) return; data = result || {}; error = ''; }
      catch (failure) { if (destroyed || run !== generation) return; error = failure.message || 'Dépenses indisponibles.'; }
      finally { if (!destroyed && run === generation) { loading = false; if (!saving) render(); } }
    }
    function startEdit() {
      if (!editable() || !data) return;
      const budget = Number(data.totaux?.budget || 0);
      editing = true; conflict = false; draft = budget > 0 ? String(budget).replace('.', ',') : ''; say(''); options.onChange?.();
      render('[name="budget"]'); host.querySelector('[name="budget"]')?.select?.();
    }
    function stopEdit() { editing = false; conflict = false; options.onChange?.(); render('[data-eex-action="edit"]'); }
    function fail(text, focus=true) { const node = host.querySelector('[data-eex-error]'); if (node) { node.textContent = text; node.hidden = false; } const input = host.querySelector('[name="budget"]'); input?.setAttribute('aria-invalid', 'true'); if (focus) input?.focus(); }
    async function save() {
      if (!editing || saving || conflict) return;
      const budget = parseBudget(draft);
      if (!(budget >= 0 && budget <= MAX_BUDGET)) { fail('Saisissez un budget en MAD, par exemple 15000, ou laissez vide.'); return; }
      if (typeof options.guardedAction !== 'function') { fail('Cette fiche ne peut pas être modifiée.'); return; }
      const version = data.budget_version;
      saving = true; host.setAttribute('aria-busy', 'true'); render(); options.onChange?.();
      try {
        const run = () => options.guardedAction(claims => api().saveFieldBudget(id(), budget, {version, claims}));
        // Field entries move the edition's revision during a trip, which leaves the record « stale » or refuses
        // the claim. The budget version still guards the value, so reload the record lease and send once more.
        const stale = () => options.getSession?.()?.state === 'stale';
        const canReload = typeof options.refresh === 'function';
        if (canReload && stale()) { await options.refresh(); if (destroyed) return; }
        let result;
        try { result = await run(); }
        catch (failure) {
          if (!(failure.code === 'record_presence_conflict' || stale()) || failure.saved || !canReload || destroyed) throw failure;
          await options.refresh();
          if (destroyed) return;
          result = await run();
        }
        if (destroyed) return;
        data = result?.context || data; saving = false; editing = false;
        render('[data-eex-action="edit"]'); say(budget > 0 ? 'Budget enregistré : '+money(budget)+'. Les téléphones le reçoivent à la prochaine connexion.' : 'Budget retiré.', 'success');
      } catch (failure) {
        if (destroyed) return;
        saving = false; conflict = failure.status === 409 || !!failure.saved || !!failure.uncertain;
        render(conflict ? '[data-eex-action="reload"]' : '');
        fail(failure.saved || failure.uncertain ? 'Le résultat n’est pas confirmé. Relisez le budget avant toute nouvelle modification.' : failure.message, !conflict);
      } finally {
        if (!destroyed) { saving = false; host.removeAttribute('aria-busy'); options.onChange?.(); }
      }
    }
    async function reread() { editing = false; conflict = false; options.onChange?.(); await load(); host.querySelector('[data-eex-action="edit"]')?.focus({preventScroll:true}); }
    host.addEventListener('input', event => { if (event.target.name === 'budget' && editing) { draft = event.target.value; event.target.removeAttribute('aria-invalid'); } });
    host.addEventListener('submit', event => { if (event.target.matches('[data-eex-form]')) { event.preventDefault(); void save(); } });
    host.addEventListener('keydown', event => { if (event.key === 'Escape' && editing && !saving && event.target.closest('[data-eex-form]')) { event.preventDefault(); stopEdit(); } });
    host.addEventListener('click', event => {
      const target = event.target.closest('[data-eex-action]'); if (!target || target.disabled || !host.contains(target)) return;
      const action = target.dataset.eexAction;
      if (action === 'retry') void load();
      else if (action === 'more') { showAll = !showAll; render(); }
      else if (action === 'edit') startEdit();
      else if (action === 'cancel' && !saving) stopEdit();
      else if (action === 'reload') void reread();
    });
    render(); void load();
    return {
      sync(next) {
        record = next; host.hidden = !available(record);
        const changed = stampOf(next) !== seen; seen = stampOf(next);
        if (editing && !editable() && !saving) { editing = false; render(); say('Reprenez la main sur la fiche pour modifier le budget.', 'error'); return; }
        if (available(record) && !editing && (!data && !loading && !error || changed && data)) void load({quiet:!!data}); else if (!editing) render();
      },
      refresh: () => editing ? Promise.resolve() : load({quiet:true}),
      busy: () => saving,
      hasDraft: () => editing && draft !== (Number(data?.totaux?.budget || 0) > 0 ? String(Number(data.totaux.budget)).replace('.', ',') : ''),
      destroy() { destroyed = true; ++generation; return true; },
    };
  }
  window.TriplanNextEditionExpenses = {mount};
})();
