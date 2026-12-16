/* Edition « Bilan terrain » in CRM Next (#837): the trip's bilan as the server computes it (entrées, expenses by
   category, difference, what clients still owe, alerts), where it stands (submitted by the accompagnateur,
   validated, closed) and the organisation's decisions through the edition lease: validate the submitted bilan,
   then close the trip, after which the field can no longer record anything. Field entries move the edition's
   revision, so the block reloads with the workspace heartbeat, never a timer of its own. Styles are the field
   cash block's (#833). */
(() => {
  'use strict';
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon = name => '<i class="fa-solid fa-'+name+'" aria-hidden="true"></i>';
  const SHOWN = 8;
  const CATEGORIES = {hebergement:'Hébergement', restauration:'Restauration', transport:'Transport', pourboires:'Pourboires', activites:'Activités', autre:'Charges extra'};
  const money = value => Number(value || 0).toLocaleString('fr-FR', {maximumFractionDigits:2})+' MAD';
  const signed = value => { const amount = Number(value || 0); return (amount > 0 ? '+' : amount < 0 ? '−' : '')+money(Math.abs(amount)); };
  const stamp = value => { const date = new Date(value); return value && !Number.isNaN(date.getTime()) ? date.toLocaleString('fr-FR', {day:'2-digit', month:'2-digit', hour:'2-digit', minute:'2-digit'}) : ''; };
  const plural = (count, one, many) => count+' '+(count > 1 ? many : one);
  const available = record => Number(record?.id) > 0 && !record.trashed && window.TriplanNextConfig?.fieldProgramme === true;

  function mount(host, initial, options={}) {
    let record = initial, data = null, error = '', loading = available(initial), destroyed = false, generation = 0, showAll = false, saving = '', arrived = false;
    const api = () => options.data || window.TriplanNextEditions;
    const id = () => Number(record.id);
    const editable = () => record.canEdit === true && !record.readOnly && !record.trashed;
    const stampOf = value => JSON.stringify(value?.revisions?.[value?.id] ?? null);
    let seen = stampOf(initial);
    host.classList.add('edition-cash', 'edition-bilan');
    // « Mode terrain » (#1056) opens this trip as the accompagnateur sees it; the field API decides what may be changed.
    const terrain = String(window.TriplanNextConfig?.baseUrl || '/CRM/')+'terrain?edition_id='+id();
    host.innerHTML = '<div class="card-heading"><h3 id="edition-bilan-'+id()+'" tabindex="-1">Bilan terrain</h3><a class="button compact" href="'+esc(terrain)+'">'+icon('person-hiking')+' Mode terrain</a></div><div data-ebl-body></div><p class="edition-expenses-feedback" data-ebl-feedback role="status" aria-live="polite" hidden></p>';
    host.setAttribute('aria-labelledby', 'edition-bilan-'+id());
    host.hidden = !available(record);
    const body = host.querySelector('[data-ebl-body]'), feedback = host.querySelector('[data-ebl-feedback]');
    function say(text, tone='') { feedback.textContent = text; feedback.hidden = !text; feedback.dataset.tone = tone; }

    function state() {
      const submitted = stamp(data.soumis_at), decidedAt = stamp(data.decide_at);
      if (data.statut === 'soumis') return [icon('paper-plane'), 'Soumis par l’accompagnateur'+(submitted ? ' le '+submitted : ''), ''];
      if (data.statut === 'valide') return [icon('circle-check'), 'Bilan validé'+(decidedAt ? ' le '+decidedAt : ''), 'is-done'];
      if (data.statut === 'cloture') return [icon('lock'), 'Voyage clôturé'+(decidedAt ? ' le '+decidedAt : '')+' : le terrain ne peut plus rien saisir', 'is-done'];
      return [icon('hourglass-half'), 'Pas encore soumis par l’accompagnateur', ''];
    }
    function decision() {
      if (!['soumis', 'valide'].includes(data.statut)) return '';
      if (data.peut_decider !== true) return '<p class="edition-section-state">L’organisation valide et clôture ce bilan.</p>';
      if (!editable()) return '<p class="edition-section-state">Reprenez la main sur la fiche pour valider ou clôturer.</p>';
      const busy = saving ? ' disabled' : '';
      return '<div class="edition-bilan-actions">'+(data.statut === 'soumis'
        ? '<button type="button" class="button primary compact" data-ebl-action="valide"'+busy+'>'+icon('check')+' '+(saving === 'valide' ? 'Validation…' : 'Valider le bilan')+'</button>'
        : '<button type="button" class="button compact" data-ebl-action="cloture"'+busy+'>'+icon('lock')+' '+(saving === 'cloture' ? 'Clôture…' : 'Clôturer le voyage')+'</button>')+'</div>';
    }
    function view() {
      const [glyph, text, tone] = state(), owing = data.clients || [], kinds = data.categories || [], open = !['valide', 'cloture'].includes(data.statut);
      const alerts = [];
      if (open && (data.alertes || []).includes('charges_vides')) alerts.push('Aucune dépense notée sur le terrain.');
      if (open && Number(data.clients_a_encaisser) > 0) alerts.push(plural(Number(data.clients_a_encaisser), 'client doit', 'clients doivent')+' encore '+money(data.reste_a_encaisser)+'.');
      // #1371: activities noted without a buy price count in no accompagnateur's commission until they have one.
      if (open && Number(data.sans_prix_achat) > 0) alerts.push(plural(Number(data.sans_prix_achat), 'activité sans prix d’achat', 'activités sans prix d’achat')+' : hors commission des accompagnateurs.');
      const facts = '<dl class="workspace-facts edition-cash-facts"><div><dt>Entrées</dt><dd>'+esc(money(data.entrees))+'</dd></div><div><dt>Dépenses</dt><dd>'+esc(money(data.depenses))+'</dd></div>'
        +'<div><dt>Différence</dt><dd'+(Number(data.difference) < 0 ? ' class="is-due"' : '')+'>'+esc(signed(data.difference))+'</dd></div>'
        +'<div><dt>Reste à encaisser</dt><dd'+(Number(data.reste_a_encaisser) > 0 ? ' class="is-due"' : '')+'>'+esc(money(data.reste_a_encaisser))+'</dd></div></dl>';
      const head = '<p class="edition-bilan-state'+(tone ? ' '+tone : '')+'">'+glyph+'<span>'+esc(text)+'</span></p>'
        +(alerts.length ? '<ul class="edition-bilan-alerts">'+alerts.map(item => '<li>'+icon('triangle-exclamation')+'<span>'+esc(item)+'</span></li>').join('')+'</ul>' : '');
      const byKind = kinds.length
        ? '<h4 class="edition-cash-title">Dépenses par catégorie</h4><ul class="edition-cash-owing">'+kinds.map(row => '<li><span>'+esc(row.libelle || CATEGORIES[row.categorie] || row.categorie)+'</span><span class="edition-cash-amount">'+Number(row.nombre || 0)+' · '+esc(money(row.montant))+'</span></li>').join('')+'</ul>'
        : '';
      const shown = showAll ? owing : owing.slice(0, SHOWN);
      const clients = owing.length
        ? '<h4 class="edition-cash-title">Clients qui doivent encore <span class="count">'+owing.length+'</span></h4><ul class="edition-cash-owing" id="edition-bilan-owing-'+id()+'">'+shown.map(row => '<li><span>'+esc(row.nom)+(row.etat === 'abandon' ? ' <span class="badge neutral">Abandon</span>' : '')+'</span><b class="edition-cash-amount">'+esc(money(row.reste_du))+'</b></li>').join('')+'</ul>'
          +(owing.length > SHOWN ? '<button type="button" class="text-button" data-ebl-action="more" aria-expanded="'+showAll+'" aria-controls="edition-bilan-owing-'+id()+'">'+(showAll ? 'Réduire' : 'Voir les '+owing.length+' clients')+'</button>' : '')
        : '';
      // What the accompagnateur confirmed per provider at the closure, and their comment (#1063).
      const confirmed = (data.confirmations || []).length
        ? '<h4 class="edition-cash-title">Payé aux prestataires sur place</h4><ul class="edition-cash-owing">'+data.confirmations.map(row => '<li><span>'+esc(row.nom)+(row.commentaire ? '<small class="edition-bilan-note">'+esc(row.commentaire)+'</small>' : '')+'</span><span class="edition-cash-amount">'+esc(money(row.montant))+'</span></li>').join('')+'</ul>'
        : '';
      const comment = data.commentaire ? '<h4 class="edition-cash-title">Commentaire de l’accompagnateur</h4><p class="edition-bilan-comment">'+esc(data.commentaire)+'</p>' : '';
      return head+facts+byKind+clients+confirmed+comment+decision();
    }
    function render(focus='') {
      const active = focus || (host.contains(document.activeElement) && document.activeElement.dataset.eblAction ? '[data-ebl-action="'+document.activeElement.dataset.eblAction+'"]' : '');
      if (!data && loading) body.innerHTML = '<p class="edition-section-state" role="status">Chargement du bilan…</p>';
      else if (!data && error) body.innerHTML = '<p class="edition-section-state">'+esc(error)+'</p><button type="button" class="button soft compact" data-ebl-action="retry">Réessayer</button>';
      else if (data) body.innerHTML = view();
      else body.innerHTML = '';
      if (active) host.querySelector(active)?.focus({preventScroll:true});
    }
    async function load({quiet=false}={}) {
      if (!available(record)) return;
      const run = ++generation; loading = true; if (!quiet) render();
      try { const result = await api().fieldBilan(id()); if (destroyed || run !== generation) return; data = result || {}; error = ''; }
      catch (failure) { if (destroyed || run !== generation) return; error = failure.message || 'Bilan indisponible.'; }
      finally { if (!destroyed && run === generation) { loading = false; if (!saving) render(); if (data && !arrived) arrive(); } }
    }
    // The « Valider le bilan » task (#1032) links here with #edition-bilan-<id>: the first load brings the block
    // into view and moves the focus to its title. Later reloads never scroll.
    function arrive() {
      arrived = true;
      if (location.hash !== '#edition-bilan-'+id()) return;
      host.scrollIntoView?.({block:'start'});
      host.querySelector('#edition-bilan-'+id())?.focus({preventScroll:true});
    }
    async function decide(statut) {
      if (saving || !data || !editable() || data.peut_decider !== true) return;
      if (typeof options.guardedAction !== 'function') { say('Cette fiche ne peut pas être modifiée.', 'error'); return; }
      const closing = statut === 'cloture';
      const details = [{label:'Entrées', value:money(data.entrees)}, {label:'Dépenses', value:money(data.depenses)}, {label:'Différence', value:signed(data.difference)}, {label:'Reste à encaisser', value:money(data.reste_a_encaisser)}];
      const approved = typeof options.confirm !== 'function' || await options.confirm(closing
        ? {title:'Clôturer ce voyage ?', message:'C’est définitif : l’application terrain n’accepte plus aucune saisie sur ce voyage.', confirmLabel:'Clôturer le voyage', danger:true, details}
        : {title:'Valider ce bilan ?', message:'Le bilan est marqué validé. Vous pourrez ensuite clôturer le voyage.', confirmLabel:'Valider le bilan', details});
      if (!approved || destroyed) return;
      const version = data.version;
      saving = statut; say(''); host.setAttribute('aria-busy', 'true'); render(); options.onChange?.();
      try {
        const run = () => options.guardedAction(claims => api().saveFieldStatut(id(), statut, {version, claims}));
        // Field entries move the edition's revision during a trip: reload the record lease and send once more.
        // The bilan version still guards the decision.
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
        data = result?.context || data; saving = '';
        // Closing removes the buttons: the focus goes back to the block's title.
        render(closing ? '#edition-bilan-'+id() : '[data-ebl-action="cloture"]');
        say(closing ? 'Voyage clôturé : le terrain ne peut plus rien saisir.' : 'Bilan validé. Vous pouvez maintenant clôturer le voyage.', 'success');
      } catch (failure) {
        if (destroyed) return;
        saving = '';
        if (failure.status === 409 || failure.saved || failure.uncertain) await load({quiet:true});
        render('[data-ebl-action="'+statut+'"]');
        say(failure.saved || failure.uncertain ? 'Le résultat n’est pas confirmé : le bilan a été relu, vérifiez son statut.' : failure.message, 'error');
      } finally {
        if (!destroyed) { saving = ''; host.removeAttribute('aria-busy'); options.onChange?.(); }
      }
    }
    host.addEventListener('click', event => {
      const target = event.target.closest('[data-ebl-action]'); if (!target || target.disabled || !host.contains(target)) return;
      const action = target.dataset.eblAction;
      if (action === 'retry') void load();
      else if (action === 'more') { showAll = !showAll; render(); }
      else if (action === 'valide' || action === 'cloture') void decide(action);
    });
    render(); void load();
    return {
      sync(next) {
        record = next; host.hidden = !available(record);
        const changed = stampOf(next) !== seen; seen = stampOf(next);
        if (available(record) && !saving && (!data && !loading && !error || changed && data)) void load({quiet:!!data}); else if (!saving) render();
      },
      refresh: () => saving ? Promise.resolve() : load({quiet:true}),
      busy: () => !!saving,
      destroy() { destroyed = true; ++generation; return true; },
    };
  }
  window.TriplanNextEditionBilan = {mount};
})();
