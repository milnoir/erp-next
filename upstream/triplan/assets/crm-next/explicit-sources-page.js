/* « Sources explicites » in CRM Next (#635): the classic DRY / Recovery page over the unchanged
   data_recovery_explicit_sources endpoint (LeadExplicitSourceRecovery, right dry-recovery.explicit-sources).
   « Fusion »: list the declared sources of every lead (list), pick the sources to merge and the label to keep,
   preview the signed plan (preview), then apply it in batches of 100 leads with resume (apply). « Historique »:
   the archived merges (history), the old values of each lead (history_details) and the restoration, previewed
   then applied in batches (restore_preview, restore). The history loads when its view first opens: its first
   read may install the archive table (LeadExplicitSourceHistory::ensureInstalled). A merge and a restoration lock
   each other and each refreshes the other's list. Full width, like « Doublons clients ». */
(() => {
  'use strict';
  const ACTION = 'data_recovery_explicit_sources';
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon = name => '<i class="fa-solid fa-'+name+'" aria-hidden="true"></i>';
  const number = value => Number(value || 0).toLocaleString('fr-FR');
  const quote = value => '« '+value+' »';
  const time = value => { const date = new Date(value); return Number.isNaN(date.getTime()) ? String(value ?? '') : date.toLocaleString('fr-FR'); };
  const sel = value => String(value).replace(/["\\]/g, '\\$&');
  const ids = list => list.slice(0, 100).join(', ')+(list.length > 100 ? '…' : '');
  const STATES = [['', 'Toutes les fusions'], ['active', 'Non restaurées'], ['partial', 'Partiellement restaurées'], ['restored', 'Restaurées']];
  const MESSAGES = {session:'Session indisponible. Rechargez la page pour vous reconnecter.', offline:'Connexion impossible. Réessayez.',
    invalid:'Réponse invalide ou session expirée. Rechargez la page.', denied:'Accès refusé ou session expirée. Rechargez la page.',
    failed:'Le traitement a échoué. Réessayez.', uncertain:'Résultat du lot inconnu. Reprenez : les leads déjà traités seront reconnus.'};
  const segments = (...args) => window.TriplanSegments?.html(...args) || '';
  const emptyState = (title, detail, glyph) => '<div class="empty-state" role="status"><span class="empty-symbol">'+icon(glyph)+'</span><strong>'+esc(title)+'</strong>'+(detail ? '<p>'+esc(detail)+'</p>' : '')+'</div>';

  function mount(host, options = {}) {
    const notice = options.notice || (() => {});
    const confirm = options.confirm || (spec => window.CrmConfirm.open(spec));
    const events = new AbortController(), signal = events.signal;
    // Merge state: the catalog, the selection, the previewed plan and its resume point.
    let groups = [], selected = new Set(), plan = null, cursor = 0, totals = null, skipped = [], busy = false, loaded = false;
    // History state: the page shown, each opened merge's details and each restoration in progress, kept across re-renders.
    let view = 'merge', historyBusy = false, historyLoaded = false, historyStale = false, historyPage = 1, historyPages = 0, historyItems = [], historySummary = '';
    let restoring = false, writing = false, destroyed = false;
    const opened = new Set(), details = new Map(), restores = new Map();

    async function request(mode, values = {}, write = false) {
      if (options.request) return options.request(mode, values, write);
      return window.CrmNextTransport.read(ACTION, {mode, ...values}, undefined, 'POST', {object:true, write, messages:MESSAGES});
    }

    host.innerHTML = '<div class="dry-page src-page">'
      + '<div class="dry-toolbar page-toolbar">'+segments('Vue', [['merge','Fusion'],['history','Historique']], 'merge', {attribute:'data-src-view', className:'dry-views'})+'</div>'
      + '<section class="dry-pane" data-src-pane="merge" aria-label="Fusion des sources explicites">'
      + '<div class="card dry-settings"><div class="dry-settings-row"><p class="src-scope">Tous les leads existants, tous produits et toutes dates, hors corbeille. Les sources non renseignées sont comptées à part.</p>'
      + '<button type="button" class="button primary" data-src-load>'+icon('magnifying-glass')+'<span>Analyser les sources</span></button></div></div>'
      + '<p class="dry-message" data-src-status role="status" aria-live="polite" hidden></p>'
      + '<div data-src-intro>'+emptyState('Aucune analyse', 'Regroupez les réponses similaires, par exemple « Ami » dans « Recommandation ». L’analyse ne modifie aucune donnée.', 'code-merge')+'</div>'
      + '<div class="src-workspace" data-src-workspace hidden><p class="dry-summary" data-src-summary></p><div class="src-merge">'
      + '<section class="card src-step" aria-labelledby="src-step-sources"><h3 id="src-step-sources">1. Sources à fusionner</h3>'
      + '<label class="field"><span>Rechercher une source</span><input type="search" data-src-search placeholder="Ex. Ami" autocomplete="off"></label>'
      + '<div class="src-list" data-src-list role="group" aria-label="Sources à fusionner"></div><p class="dry-muted" data-src-selection aria-live="polite"></p></section>'
      + '<section class="card src-step" aria-labelledby="src-step-target"><h3 id="src-step-target">2. Source à conserver</h3>'
      + '<label class="field"><span>Choisir une valeur existante</span><select data-src-existing><option value="">Choisir…</option></select></label>'
      + '<label class="field"><span>Ou saisir le libellé souhaité</span><input type="text" maxlength="255" data-src-target placeholder="Ex. Recommandation" autocomplete="off"></label>'
      + '<p class="field-hint">Les sources cochées seront remplacées par ce libellé dans les leads concernés.</p>'
      + '<button type="button" class="button" data-src-preview disabled>'+icon('eye')+'<span>Prévisualiser la fusion</span></button></section></div>'
      + '<section class="card src-review" data-src-review aria-labelledby="src-step-apply" hidden><h3 id="src-step-apply">3. Appliquer dans le CRM</h3>'
      + '<ul class="src-mappings" data-src-mappings></ul><p class="src-impact" data-src-impact></p>'
      + '<button type="button" class="button primary" data-src-apply disabled>Appliquer la fusion dans le CRM</button></section></div>'
      + '<p class="dry-message src-result" data-src-result role="status" aria-live="polite" hidden></p></section>'
      + '<section class="dry-pane" data-src-pane="history" aria-label="Historique des fusions de sources explicites" hidden>'
      + '<form class="card dry-history-filters" data-src-history-form><div class="dry-settings-row">'
      + '<label class="field"><span>État</span><select data-src-history-state>'+STATES.map(([value, label]) => '<option value="'+value+'">'+label+'</option>').join('')+'</select></label>'
      + '<label class="field dry-search"><span>Source, ID du lead ou auteur</span><input type="search" maxlength="200" data-src-history-search></label>'
      + '<button type="submit" class="button">'+icon('magnifying-glass')+'<span>Rechercher</span></button></div>'
      + '<p class="field-hint">Les anciennes fusions enregistrées sont incluses. La restauration remet les anciennes valeurs ; les leads modifiés depuis, supprimés ou dans la corbeille sont préservés.</p></form>'
      + '<p class="dry-message" data-src-history-status role="status" aria-live="polite" tabindex="-1"></p>'
      + '<ul class="dry-history" data-src-history-rows aria-label="Fusions archivées"></ul>'
      + '<footer class="dry-pager" hidden><button type="button" class="icon-button" data-src-history-previous aria-label="Page précédente">'+icon('chevron-left')+'</button><span data-src-history-page aria-live="polite"></span>'
      + '<button type="button" class="icon-button" data-src-history-next aria-label="Page suivante">'+icon('chevron-right')+'</button></footer></section></div>';
    window.TriplanSegments?.mount(host);
    const el = key => host.querySelector('[data-src-'+key+']');
    const pane = el('pane="merge"'), historyPane = el('pane="history"');
    const say = (node, text, tone = '') => { node.textContent = text; node.hidden = !text; node.dataset.tone = tone; };
    const status = (text, error = false) => say(el('status'), text, error ? 'error' : '');
    const historyStatus = (text, error = false) => { const node = el('history-status'); node.textContent = text; node.dataset.tone = error ? 'error' : ''; };
    // The shared choice pickers mirror their native select's options, value and disabled state on refresh.
    const refreshChoices = root => window.PrototypeControls?.enhance?.(root);
    const focusLater = selector => setTimeout(() => { if (!destroyed) host.querySelector(selector)?.focus(); }, 0);

    // ── Fusion ──
    function controls() {
      if (destroyed) return;
      const locked = busy || restoring;
      pane.setAttribute('aria-busy', String(locked));
      pane.querySelectorAll('button, input, select').forEach(control => { control.disabled = locked; });
      el('preview').disabled = locked || !selected.size || !el('target').value.trim();
      el('apply').disabled = locked || !plan;
      historyControls();
      refreshChoices(pane);
    }
    function invalidate() {
      plan = null; cursor = 0; totals = null; skipped = [];
      el('review').hidden = true; el('apply').textContent = 'Appliquer la fusion dans le CRM';
      controls();
    }
    function selection() {
      const count = groups.filter(group => selected.has(group.id)).reduce((sum, group) => sum + group.count, 0);
      el('selection').textContent = number(selected.size)+' source(s) sélectionnée(s) · '+number(count)+' lead(s)';
    }
    function renderList() {
      const search = el('search').value.trim().toLocaleLowerCase('fr');
      const rows = groups.filter(group => group.value.toLocaleLowerCase('fr').includes(search));
      el('list').innerHTML = rows.length ? rows.map(group => '<label class="src-row"><input type="checkbox" data-src-source value="'+esc(group.id)+'"'+(selected.has(group.id) ? ' checked' : '')+'>'
        +'<span>'+esc(quote(group.value))+'</span><strong>'+number(group.count)+'</strong></label>').join('') : '<p class="dry-muted">Aucune source correspondante.</p>';
      controls();
    }
    async function load() {
      const data = await request('list');
      if (destroyed) return;
      groups = Array.isArray(data.groups) ? data.groups : []; selected.clear(); loaded = true;
      el('search').value = ''; el('target').value = '';
      el('existing').innerHTML = '<option value="">Choisir…</option>'+groups.map(group => '<option value="'+esc(group.id)+'">'+esc(group.value)+'</option>').join('');
      el('summary').textContent = number(data.total)+' leads · '+number(groups.length)+' sources · '+number(data.missing)+' sans source renseignée';
      el('intro').hidden = true; el('workspace').hidden = false;
      el('load').querySelector('span').textContent = 'Actualiser les sources';
      invalidate(); renderList(); selection();
    }
    async function run(work) {
      if (busy || restoring || destroyed) return;
      busy = true; controls();
      try { await work(); }
      catch (error) { if (!destroyed) status(error.message, true); }
      finally { busy = false; if (!destroyed) controls(); }
    }
    const analyse = () => run(async () => {
      invalidate(); say(el('result'), ''); status('Analyse des sources…');
      await load(); status('Analyse terminée. Sélectionnez les sources à regrouper.');
    });
    const preview = () => run(async () => {
      invalidate(); say(el('result'), ''); status('Préparation du récapitulatif…');
      const data = await request('preview', {sources:JSON.stringify([...selected]), target:el('target').value});
      if (destroyed) return;
      plan = data;
      el('mappings').innerHTML = (data.sources || []).map(source => '<li>'+esc(quote(source.value)+' → '+quote(data.target)+' : '+number(source.count)+' lead(s)')+'</li>').join('');
      el('impact').textContent = number(data.affected)+' lead(s) à modifier. '+quote(data.target)+' : '+number(data.destination_count)+' avant, '+number(data.after_count)+' après la fusion.';
      el('apply').textContent = 'Appliquer la fusion à '+number(data.affected)+' lead(s)';
      el('review').hidden = false; status('Récapitulatif prêt. Aucune donnée modifiée.');
    });
    const apply = () => run(async () => {
      if (!plan) return;
      totals ||= {updated:0, unchanged:0, skipped:0};
      writing = true;
      try {
        let complete = false;
        while (!complete) {
          status('Fusion en cours : '+number(cursor)+' / '+number(plan.affected)+' leads traités…');
          const result = await request('apply', {plan:plan.plan, signature:plan.signature, confirmed:'1', cursor:String(cursor)}, true);
          if (destroyed) return;
          if (!result.complete && !(Number(result.cursor) > cursor)) throw new Error('Progression interrompue. Réessayez.');
          cursor = Number(result.cursor); complete = !!result.complete;
          Object.keys(totals).forEach(key => { totals[key] += Number(result[key]) || 0; });
          skipped.push(...(result.skipped_ids || []));
        }
        say(el('result'), number(totals.updated)+' lead(s) corrigé(s), '+number(totals.unchanged)+' déjà à jour, '+number(totals.skipped)+' ignoré(s) car modifié(s) depuis la prévisualisation.'
          +(skipped.length ? ' Leads à revérifier : '+ids(skipped)+'.' : ''));
        notice('Fusion appliquée.');
        invalidate(); status('Fusion terminée. Actualisation des sources…');
        try { await load(); status('Fusion terminée dans le CRM.'); }
        catch (error) { status('Fusion terminée. Actualisez la liste des sources : '+error.message); }
      } catch (error) {
        el('apply').textContent = 'Reprendre la fusion';
        throw error;
      } finally {
        writing = false;
        // A merge changes the history, even when interrupted.
        historyStale = true;
        if (!destroyed && view === 'history') void loadHistory(1);
      }
    });

    // ── Historique ──
    function historyControls() {
      if (destroyed) return;
      const locked = historyBusy || busy;
      historyPane.setAttribute('aria-busy', String(historyBusy));
      historyPane.querySelectorAll('button, input, select').forEach(control => { control.disabled = locked || control.hasAttribute('data-src-unavailable'); });
      el('history-previous').disabled = locked || historyPage <= 1;
      el('history-next').disabled = locked || historyPage >= historyPages;
      refreshChoices(historyPane);
    }
    function setHistoryBusy(value) { historyBusy = value; historyControls(); }
    const stateLabel = event => event.restored === event.affected ? 'Restaurée' : event.restored ? 'Partiellement restaurée' : 'Fusion appliquée';
    function detailBody(id) {
      const state = details.get(id);
      if (!state || state.loading) return '<p class="dry-muted">Chargement des anciennes données…</p>';
      if (state.error) return '<p class="dry-error">'+esc(state.error)+'</p><button type="button" class="button" data-src-detail-retry="'+esc(id)+'">Réessayer</button>';
      const heads = ['Lead', 'Source · avant', 'Source · après', 'Restauration'];
      const rows = state.items.map(item => [ '#'+item.lead_id, (item.before || []).map(quote).join(' · '), quote(item.after),
        item.restored ? time(item.restored.at)+' · '+item.restored.actor.name+' (utilisateur #'+item.restored.actor.id+')' : 'Non restaurée']);
      return '<div class="src-table-wrap" role="region" tabindex="0" aria-label="Anciennes données des leads"><table class="src-table"><caption class="sr-only">Anciennes données des leads</caption><thead><tr>'
        +heads.map(head => '<th scope="col">'+head+'</th>').join('')+'</tr></thead><tbody>'
        +rows.map(row => '<tr>'+row.map((value, index) => '<td data-label="'+heads[index]+'">'+esc(value)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>'
        +'<div class="dry-pager"><button type="button" class="button" data-src-detail-page="'+esc(id)+'" data-page="'+(state.page - 1)+'"'+(state.page <= 1 ? ' data-src-unavailable' : '')+'>Leads précédents</button>'
        +'<span>Page '+state.page+' sur '+state.pages+' · '+number(state.total)+' lead(s)</span>'
        +'<button type="button" class="button" data-src-detail-page="'+esc(id)+'" data-page="'+(state.page + 1)+'"'+(state.page >= state.pages ? ' data-src-unavailable' : '')+'>Leads suivants</button></div>';
    }
    function restorePanel(id) {
      const state = restores.get(id);
      if (!state?.open) return '';
      const ready = state.review && !state.pending;
      return '<div class="src-restore" data-src-restore-panel="'+esc(id)+'"><h4>Restaurer les sources avant la fusion</h4>'
        +(state.explanation ? '<p>'+esc(state.explanation)+'</p>' : '')
        +'<p class="dry-muted" role="status" aria-live="polite">'+esc(state.feedback || '')+'</p>'
        +(ready ? '<div class="src-restore-actions"><button type="button" class="button primary" data-src-restore-confirm="'+esc(id)+'"'+(state.review.affected ? '' : ' data-src-unavailable')+'>'+esc(state.label || 'Confirmer la restauration')+'</button>'
          +'<button type="button" class="button" data-src-restore-cancel="'+esc(id)+'">Annuler</button></div>' : '')+'</div>';
    }
    function entry(event) {
      const id = String(event.id), open = opened.has(id), complete = event.restored === event.affected;
      return '<li class="dry-event" data-src-event="'+esc(id)+'"><div class="src-event-head">'
        +'<div class="dry-event-when"><time datetime="'+esc(event.at)+'">'+esc(time(event.at))+'</time><strong>'+esc(event.actor?.name || '')+'</strong><small class="dry-muted">Utilisateur #'+Number(event.actor?.id)+'</small></div>'
        +'<div class="src-event-sources"><small class="dry-role">Sources · avant</small>'+(event.sources || []).map(source => '<span>'+esc(quote(source.value)+' · '+number(source.count)+' lead(s)')+'</span>').join('')+'</div>'
        +'<div class="src-event-target"><small class="dry-role">Source · après</small><strong>'+esc(quote(event.target))+'</strong></div>'
        +'<div class="src-event-state"><strong>'+number(event.affected)+' lead(s) corrigé(s)</strong><span class="dry-level" data-level="'+(complete ? 'restored' : event.restored ? 'medium' : 'merge')+'">'+stateLabel(event)+'</span>'
        +'<small class="dry-muted">'+number(event.restored)+' / '+number(event.affected)+' restauré(s)</small></div>'
        +'<div class="dry-event-actions"><button type="button" class="button" data-src-event-toggle="'+esc(id)+'" aria-expanded="'+open+'" aria-controls="src-event-'+esc(id)+'">'+(open ? 'Masquer les détails' : 'Voir les anciennes données')+'</button>'
        +(complete ? '' : '<button type="button" class="button" data-src-restore="'+esc(id)+'">'+icon('rotate-left')+'<span>Restaurer la fusion</span></button>')+'</div></div>'
        +'<div class="dry-event-details" id="src-event-'+esc(id)+'"'+(open ? '' : ' hidden')+'>'+restorePanel(id)+'<div data-src-detail-body="'+esc(id)+'">'+(open ? detailBody(id) : '')+'</div></div></li>';
    }
    const paintEntry = id => { const node = host.querySelector('[data-src-event="'+sel(id)+'"]'), event = historyItems.find(item => String(item.id) === id); if (node && event) node.outerHTML = entry(event); historyControls(); };
    async function loadHistory(target = historyPage) {
      if (historyBusy || destroyed) return;
      setHistoryBusy(true); historyStatus('Chargement de l’historique…');
      try {
        const data = await request('history', {status:el('history-state').value, search:el('history-search').value.trim(), page:String(Math.max(1, target))});
        if (destroyed) return;
        historyPage = Number(data.page) || 1; historyPages = Number(data.pages) || 0; historyItems = data.items || [];
        historyLoaded = true; historyStale = false;
        el('history-rows').innerHTML = historyItems.map(entry).join('');
        historySummary = data.total ? number(data.total)+' fusion(s) archivée(s)' : 'Aucune fusion archivée avec ces critères.';
        historyStatus(historySummary);
        el('history-page').textContent = data.total ? 'Page '+historyPage+' sur '+historyPages : '0 fusion';
        el('history-page').closest('.dry-pager').hidden = historyPages <= 1;
      } catch (error) { if (!destroyed) historyStatus(error.message, true); }
      finally { if (!destroyed) setHistoryBusy(false); }
    }
    async function loadDetails(id, page = 1) {
      if (historyBusy || destroyed) return;
      details.set(id, {...details.get(id), loading:true, error:''}); paintEntry(id); setHistoryBusy(true);
      try {
        const data = await request('history_details', {batch:id, page:String(page)});
        details.set(id, {items:data.items || [], page:Number(data.page) || 1, pages:Number(data.pages) || 1, total:Number(data.total) || 0});
      } catch (error) { details.set(id, {error:error.message, page}); }
      finally { if (!destroyed) { setHistoryBusy(false); paintEntry(id); } }
    }
    function toggle(id) {
      const open = !opened.has(id);
      open ? opened.add(id) : opened.delete(id);
      paintEntry(id); focusLater('[data-src-event-toggle="'+sel(id)+'"]');
      if (open && !details.has(id)) void loadDetails(id);
    }
    async function previewRestore(id) {
      if (historyBusy || busy || destroyed) return;
      opened.add(id);
      restores.set(id, {open:true, pending:true, feedback:'Vérification des données à restaurer…', explanation:''}); paintEntry(id); setHistoryBusy(true);
      const state = restores.get(id);
      try {
        const review = await request('restore_preview', {batch:id});
        Object.assign(state, {review, cursor:0, totals:{updated:0, unchanged:0, skipped:0}, skipped:[...(review.skipped_ids || [])], pending:false,
          explanation:number(review.affected)+' lead(s) à restaurer, '+number(review.restored)+' déjà restauré(s), '+number(review.skipped)+' préservé(s) car modifié(s) ou indisponible(s).',
          feedback:review.skipped_ids?.length ? 'Leads à revérifier : '+ids(review.skipped_ids)+'.' : '', label:'Confirmer la restauration'});
      } catch (error) { Object.assign(state, {pending:false, review:null, feedback:error.message}); }
      finally {
        if (!destroyed) {
          setHistoryBusy(false); paintEntry(id);
          if (!details.has(id)) void loadDetails(id);
          focusLater(state.review?.affected ? '[data-src-restore-confirm="'+sel(id)+'"]' : state.review ? '[data-src-restore-cancel="'+sel(id)+'"]' : '[data-src-restore="'+sel(id)+'"]');
        }
      }
    }
    function cancelRestore(id) { restores.delete(id); paintEntry(id); focusLater('[data-src-restore="'+sel(id)+'"]'); }
    async function restore(id) {
      const state = restores.get(id);
      if (historyBusy || busy || destroyed || !state?.review?.affected) return;
      if (!(await confirm({title:'Restaurer cette fusion ?', message:state.explanation, confirmLabel:'Restaurer', cancelLabel:'Fermer', danger:false}))) { focusLater('[data-src-restore-confirm="'+sel(id)+'"]'); return; }
      if (destroyed) return;
      setHistoryBusy(true); restoring = true; writing = true; controls();
      let complete = false;
      try {
        while (!complete) {
          state.feedback = 'Restauration en cours : '+number(state.cursor)+' / '+number(state.review.affected)+' leads traités…'; paintEntry(id);
          const result = await request('restore', {plan:state.review.plan, signature:state.review.signature, cursor:String(state.cursor), confirmed:'1'}, true);
          if (destroyed) return;
          if (!result.complete && !(Number(result.cursor) > state.cursor)) throw new Error('Progression interrompue. Réessayez.');
          state.cursor = Number(result.cursor); complete = !!result.complete;
          Object.keys(state.totals).forEach(key => { state.totals[key] += Number(result[key]) || 0; });
          state.skipped.push(...(result.skipped_ids || []));
        }
      } catch (error) { state.feedback = error.message; state.label = 'Reprendre la restauration'; }
      finally {
        restoring = false; writing = false;
        if (!destroyed) { setHistoryBusy(false); controls(); paintEntry(id); }
      }
      if (destroyed) return;
      // The restored leads have their old sources again: the merge list is re-read.
      if (loaded) void run(async () => { invalidate(); await load(); status('Sources actualisées après restauration.'); });
      if (!complete) return;
      const done = number(state.totals.updated + state.totals.unchanged)+' lead(s) restauré(s), '+number(state.skipped.length)+' préservé(s).'+(state.skipped.length ? ' Leads à revérifier : '+ids(state.skipped)+'.' : '');
      restores.delete(id); details.delete(id);
      await loadHistory();
      historyStatus(done); notice('Fusion restaurée.');
      // An open entry shows its leads again, now marked restored.
      if (opened.has(id) && historyItems.some(item => String(item.id) === id)) await loadDetails(id);
      focusLater('[data-src-history-status]');
    }
    function showView(next) {
      view = next;
      pane.hidden = view !== 'merge'; historyPane.hidden = view !== 'history';
      if (view === 'history' && (!historyLoaded || historyStale)) void loadHistory(historyLoaded ? historyPage : 1);
    }

    host.addEventListener('click', event => {
      const target = event.target.closest('button');
      if (!target || !host.contains(target) || target.disabled) return;
      if (target.hasAttribute('data-src-view')) { showView(target.dataset.srcView); return; }
      if (target.hasAttribute('data-src-load')) { void analyse(); return; }
      if (target.hasAttribute('data-src-preview')) { void preview(); return; }
      if (target.hasAttribute('data-src-apply')) { void apply(); return; }
      if (target.hasAttribute('data-src-history-previous')) { void loadHistory(historyPage - 1); return; }
      if (target.hasAttribute('data-src-history-next')) { void loadHistory(historyPage + 1); return; }
      if (target.hasAttribute('data-src-event-toggle')) { toggle(target.dataset.srcEventToggle); return; }
      if (target.hasAttribute('data-src-detail-retry')) { void loadDetails(target.dataset.srcDetailRetry, details.get(target.dataset.srcDetailRetry)?.page || 1); return; }
      if (target.hasAttribute('data-src-detail-page')) { void loadDetails(target.dataset.srcDetailPage, Number(target.dataset.page)); return; }
      if (target.hasAttribute('data-src-restore')) { void previewRestore(target.dataset.srcRestore); return; }
      if (target.hasAttribute('data-src-restore-confirm')) { void restore(target.dataset.srcRestoreConfirm); return; }
      if (target.hasAttribute('data-src-restore-cancel')) cancelRestore(target.dataset.srcRestoreCancel);
    }, {signal});
    host.addEventListener('change', event => {
      const target = event.target;
      if (target.matches('[data-src-source]')) { target.checked ? selected.add(target.value) : selected.delete(target.value); invalidate(); selection(); }
      else if (target.matches('[data-src-existing]')) { el('target').value = groups.find(group => group.id === target.value)?.value || ''; invalidate(); }
      else if (target.matches('[data-src-history-state]')) void loadHistory(1);
    }, {signal});
    host.addEventListener('input', event => {
      if (event.target.matches('[data-src-search]')) renderList();
      else if (event.target.matches('[data-src-target]')) { el('existing').value = ''; invalidate(); }
    }, {signal});
    host.addEventListener('submit', event => { if (event.target.matches('[data-src-history-form]')) { event.preventDefault(); void loadHistory(1); } }, {signal});
    host.addEventListener('keydown', event => {
      const panel = event.target.closest?.('[data-src-restore-panel]');
      if (panel && event.key === 'Escape' && !historyBusy) { event.preventDefault(); cancelRestore(panel.dataset.srcRestorePanel); }
    }, {signal});
    controls();

    return {
      ready:Promise.resolve(),
      // Only a merge or a restoration in flight warns before leaving; the server recognizes a resumed batch.
      hasPending:() => writing,
      destroy() { destroyed = true; events.abort(); }
    };
  }
  window.TriplanNextExplicitSources = {mount};
})();
