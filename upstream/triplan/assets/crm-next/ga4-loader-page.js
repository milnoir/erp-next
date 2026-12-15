/* « Google Analytics 4 » (#666 part 2): the classic /CRM/ga4-loader page. Three cards, as on the classic page: the
   property connection (identifiers, public hosts, the service account kept server-side, the daily sync and the
   dashboard switch; « Tester » checks the saved connection), the load of a period (one bounded report page per
   background step: progress, resume after a failure, stop) and the imported reports, 100 lines a page. Every operation
   is the classic triplan_ga4_loader action (status, save, test, start, cancel, resume, preview) with its own nonce,
   which the shell gives on this page only (TriplanNextConfig.ga4Loader); the classic action checks the administrator
   and the right again. The state is read again every 5 s while a load runs, every 20 s otherwise. */
(() => {
  'use strict';
  const ACTION = 'triplan_ga4_loader';
  const PAGE = 100;
  const FIELDS = [['property_id', 'ID de propriété GA4', 'text'], ['stream_id', 'ID du flux Web', 'text'], ['timezone', 'Fuseau de la propriété', 'text'], ['history_start', 'Début de collecte', 'date']];
  const KINDS = [['totals', 'Audience quotidienne'], ['acquisition', 'Acquisition'], ['landing', 'Pages d’entrée'], ['devices', 'Appareils'], ['countries', 'Pays']];
  const METRICS = [['days', 'Jours traités'], ['processed', 'Lignes importées'], ['missing', 'Jours sans données'], ['limited', 'Jours restreints']];
  const LABELS = {date:'Date', totalUsers:'Utilisateurs', activeUsers:'Actifs', newUsers:'Nouveaux', sessions:'Sessions', engagedSessions:'Sessions engagées', screenPageViews:'Pages vues',
    userEngagementDuration:'Engagement (s)', sessionDefaultChannelGroup:'Canal', sessionSource:'Source', sessionMedium:'Support', sessionCampaignId:'ID campagne', sessionCampaignName:'Campagne',
    landingPage:'Page d’entrée', deviceCategory:'Appareil', country:'Pays'};
  const WRITES = ['save', 'start', 'cancel', 'resume'];
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
  const icon = name => '<i class="fa-solid fa-'+name+'" aria-hidden="true"></i>';
  const numbers = new Intl.NumberFormat('fr-FR');
  const count = value => numbers.format(Number(value) || 0);
  const factor = value => (Number(value) || 0).toFixed(3).replace('.', ',');
  const dayBefore = iso => { const date = new Date(iso+'T00:00:00Z'); if (Number.isNaN(date.getTime())) return iso; date.setUTCDate(date.getUTCDate() - 1); return date.toISOString().slice(8, 10)+'/'+date.toISOString().slice(5, 7)+'/'+date.toISOString().slice(0, 4); };
  const messages = {session:'Session indisponible. Rechargez la page pour vous reconnecter.', offline:'Connexion impossible. La prochaine vérification récupérera l’état du serveur.',
    invalid:'Réponse invalide ou session expirée. Rechargez la page.', denied:'Accès refusé ou session expirée. Rechargez la page.', failed:'Opération GA4 impossible.',
    uncertain:'Résultat inconnu. La prochaine vérification récupérera l’état du serveur.'};

  function mount(host, options = {}) {
    const transport = () => options.transport || window.CrmNextTransport;
    const setup = options.config || {};
    const events = new AbortController(), on = (type, handler) => host.addEventListener(type, handler, {signal:events.signal});
    const q = selector => host.querySelector(selector);
    let job = {}, configured = false, busy = false, ready = false, timer = 0, offset = 0, total = 0, dead = false, revision = null, inflight = null, failure = '';

    function shell() {
      return '<div class="al-page"><header class="al-head"><p class="al-eyebrow">'+icon('chart-line')+'Paramètres développeur</p><h1>Google Analytics 4</h1>'
        +'<p>Historique, synchronisation quotidienne et audience du tableau de bord.</p></header>'
        +'<p class="al-notice" data-ga4-notice role="status" aria-live="polite" hidden></p>'
        +'<section class="card al-card" aria-labelledby="ga4-connection-title"><div class="al-card-head"><h2 id="ga4-connection-title">Connexion à la propriété</h2>'
        +'<p>La propriété Triplan est préremplie. L’ID de mesure du site reste inchangé. Pour lire les rapports depuis le CRM, activez Google Analytics Data API et accordez le rôle <strong>Lecteur</strong> au compte de service dans cette propriété.</p></div>'
        +'<form class="al-form" data-ga4-config novalidate><input type="hidden" name="revision"><div class="al-grid">'
        +FIELDS.map(([name, label, type]) => '<label class="field">'+esc(label)+'<input name="'+name+'" type="'+type+'" autocomplete="off" spellcheck="false" required></label>').join('')
        +'<label class="field al-wide">Domaines publics inclus<input name="hosts" autocomplete="off" spellcheck="false" required><span class="field-hint">Noms exacts séparés par des virgules. Staging, localhost et le CRM sont exclus s’ils ne figurent pas ici.</span></label>'
        +'<label class="field al-wide">Compte de service Google (JSON)<textarea name="service_account_json" rows="4" autocomplete="off" spellcheck="false" placeholder="Laisser vide pour conserver le secret enregistré"></textarea>'
        +'<span class="field-hint" data-ga4-credential>Le secret reste côté serveur et n’est jamais réaffiché.</span></label>'
        +'<label class="al-check al-wide"><input name="sync_enabled" type="checkbox" value="1"><span>Synchronisation quotidienne des 14 derniers jours</span></label>'
        +'<label class="al-check al-wide"><input name="dashboard_enabled" type="checkbox" value="1"><span>Utiliser GA4 pour les visiteurs du tableau de bord</span></label></div>'
        +'<p class="al-note" data-ga4-visitors></p>'
        +'<div class="al-actions"><button type="submit" class="button primary" data-ga4-save>'+icon('floppy-disk')+'<span>Enregistrer</span></button>'
        +'<button type="button" class="button" data-ga4-op="test">'+icon('plug-circle-check')+'<span>Tester la connexion enregistrée</span></button></div></form></section>'
        +'<section class="card al-card" aria-labelledby="ga4-import-title"><div class="al-card-head"><h2 id="ga4-import-title">Charger les rapports quotidiens</h2>'
        +'<p>Audience, acquisition, pages d’entrée, appareils et pays. Chaque lot est publié après réception complète. Une nouvelle importation remplace la version sélectionnée, sans additionner les chiffres.</p></div>'
        +'<form class="al-form" data-ga4-import novalidate><div class="al-grid al-dates">'
        +'<label class="field">Du<input type="date" name="start" required></label><label class="field">Au<input type="date" name="end" required></label></div>'
        +'<div class="al-actions"><button type="submit" class="button primary" data-ga4-start>'+icon('download')+'<span>Charger la période</span></button>'
        +'<button type="button" class="button" data-ga4-op="resume" hidden>'+icon('rotate-right')+'<span>Reprendre</span></button>'
        +'<button type="button" class="button is-danger" data-ga4-op="cancel" hidden>'+icon('stop')+'<span>Arrêter</span></button></div></form>'
        +'<div class="al-progress"><p data-ga4-progress-message role="status" aria-live="polite">Lecture de la progression…</p>'
        +'<progress data-ga4-progress max="100" value="0" aria-label="Progression du chargement"></progress></div>'
        +'<dl class="al-metrics">'+METRICS.map(([key, label]) => '<div><dt>'+esc(label)+'</dt><dd data-ga4-count="'+key+'">0</dd></div>').join('')+'</dl>'
        +'<p class="al-meta" data-ga4-last-sync></p></section>'
        +'<section class="card al-card" aria-labelledby="ga4-preview-title"><div class="al-card-head"><h2 id="ga4-preview-title">Données importées</h2>'
        +'<p>Utilise la période du formulaire ci-dessus. Les utilisateurs de chaque ligne ne constituent pas un total unique entre journées ou canaux.</p></div>'
        +'<div class="al-actions al-preview-bar"><label class="field al-inline">Rapport<select data-ga4-kind>'+KINDS.map(([value, label]) => '<option value="'+value+'">'+esc(label)+'</option>').join('')+'</select></label>'
        +'<button type="button" class="button" data-ga4-preview>'+icon('table')+'<span>Afficher</span></button></div>'
        +'<p class="al-meta" data-ga4-preview-status aria-live="polite"></p>'
        +'<div class="al-table" role="region" aria-label="Rapport GA4" tabindex="0" hidden><table><thead data-ga4-head></thead><tbody data-ga4-body></tbody></table></div>'
        +'<div class="al-actions al-pager"><button type="button" class="button" data-ga4-page="-1" disabled>'+icon('chevron-left')+'<span>Précédent</span></button>'
        +'<button type="button" class="button" data-ga4-page="1" disabled><span>Suivant</span>'+icon('chevron-right')+'</button></div></section></div>';
    }

    function controls() {
      if (!q('[data-ga4-config]')) return;
      host.querySelector('.al-page').setAttribute('aria-busy', String(busy));
      host.querySelectorAll('.al-page button').forEach(button => { button.disabled = busy || !ready; });
      q('[data-ga4-config]').querySelectorAll('input,textarea,button').forEach(input => { input.disabled = busy || !ready || !!job.active; });
      q('[data-ga4-start]').disabled = busy || !ready || !configured || !!job.active;
      q('[data-ga4-op="test"]').disabled = busy || !configured || !!job.active;
      q('[data-ga4-op="cancel"]').hidden = !job.active;
      q('[data-ga4-op="resume"]').hidden = job.status !== 'failed';
      q('[data-ga4-page="-1"]').disabled = busy || offset === 0;
      q('[data-ga4-page="1"]').disabled = busy || offset + PAGE >= total;
    }

    function say(text, error) {
      const notice = q('[data-ga4-notice]');
      if (!notice) return;
      notice.textContent = text || ''; notice.hidden = !text; notice.classList.toggle('is-error', !!error);
    }

    function visitors(config) {
      if (String(config.native_from || '') === '') return 'Les visiteurs du tableau de bord sont les utilisateurs distincts de la période sélectionnée. Les journées et canaux ne sont pas additionnés pour calculer ce total. Désactiver GA4 restaure l’affichage du compteur interne, conservé séparément.';
      return '<strong>Visiteurs du tableau de bord : GA4 jusqu’au '+esc(dayBefore(config.native_from))+', puis compteur interne × '+esc(factor(config.native_visitors_factor))+'</strong> (pages vues × '
        +esc(factor(config.native_views_factor))+'), car le bandeau cookies masque la plupart des visiteurs à GA4. Les visiteurs quotidiens sont additionnés sur toute période.';
    }

    function preview(data) {
      total = Number(data.total) || 0;
      const rows = Array.isArray(data.rows) ? data.rows : [], head = q('[data-ga4-head]'), body = q('[data-ga4-body]');
      if (rows.length) {
        const dimensions = Object.keys(rows[0].dimensions || {}), metrics = Object.keys(rows[0].metrics || {});
        head.innerHTML = '<tr>'+dimensions.concat(metrics).map(name => '<th scope="col"'+(metrics.includes(name) ? ' class="is-number"' : '')+'>'+esc(LABELS[name] || name)+'</th>').join('')+'</tr>';
        body.innerHTML = rows.map(row => '<tr>'+dimensions.map(key => '<td>'+esc(row.dimensions[key])+'</td>').join('')
          +metrics.map(key => '<td class="is-number">'+esc(Number(row.metrics[key]).toLocaleString('fr-FR'))+'</td>').join('')+'</tr>').join('');
      } else { head.innerHTML = ''; body.innerHTML = ''; }
      const flags = Array.isArray(data.flags) ? data.flags : [], missing = Array.isArray(data.missing_dates) ? data.missing_dates : [];
      let text = total ? (offset + 1)+'–'+(offset + rows.length)+' sur '+count(total)+' lignes.'+(flags.length ? ' Rapport soumis à des restrictions Google : '+flags.join(', ')+'.' : '') : 'Aucune ligne importée pour cette période.';
      if (missing.length) text += ' Dates sans données : '+missing.slice(0, 20).join(', ')+(missing.length > 20 ? '… ('+missing.length+' jours)' : '')+'.';
      q('[data-ga4-preview-status]').textContent = text;
      q('.al-table').hidden = !rows.length;
    }

    function render(data, operation) {
      if (!q('[data-ga4-config]')) host.innerHTML = shell();
      const form = q('[data-ga4-config]'), config = data.config || {};
      job = data.job || {}; configured = !!config.configured;
      if (revision === null || operation === 'save') {
        FIELDS.forEach(([name]) => { form.elements[name].value = config[name] ?? ''; });
        form.elements.hosts.value = (Array.isArray(config.hosts) ? config.hosts : []).join(', ');
        ['sync_enabled', 'dashboard_enabled'].forEach(name => { form.elements[name].checked = !!config[name]; });
        form.elements.revision.value = revision = config.revision ?? '';
        q('[data-ga4-visitors]').innerHTML = visitors(config);
        if (operation !== 'save') {
          const dates = q('[data-ga4-import]');
          dates.elements.start.value = config.history_start || '';
          dates.elements.end.value = setup.yesterday || '';
          if (setup.yesterday) dates.elements.end.max = setup.yesterday;
        }
      } else if (revision !== (config.revision ?? '')) {
        say('La configuration a changé ailleurs. Rechargez la page avant d’enregistrer vos modifications.', true);
      }
      q('[data-ga4-credential]').textContent = configured ? 'Compte enregistré : '+(config.service_account_email || '')+'. Laisser vide pour le conserver.'
        : 'Aucun compte de service enregistré. La connexion de l’assistant ne fournit pas d’autorisation au serveur CRM.';
      q('[data-ga4-progress-message]').textContent = job.message || 'Aucun chargement lancé.';
      q('[data-ga4-progress]').value = job.total_days ? Math.min(100, 100 * (Number(job.days) || 0) / job.total_days) : 0;
      host.querySelectorAll('[data-ga4-count]').forEach(node => { node.textContent = count(job[node.dataset.ga4Count]); });
      const last = data.last_sync;
      q('[data-ga4-last-sync]').textContent = last ? 'Dernière période terminée : '+last.start+' → '+last.end+' · '+last.at+(job.detail_warnings ? ' · Certains rapports détaillés sont restreints.' : '') : '';
      if (data.preview) preview(data.preview);
      if (operation === 'save') { form.elements.service_account_json.value = ''; say('Configuration enregistrée. Testez la connexion avant de charger l’historique.'); }
      if (data.test) say(String(data.test.message || '')+(Array.isArray(data.test.flags) && data.test.flags.length ? ' Restrictions : '+data.test.flags.join(', ') : ''));
    }

    function values(operation) {
      const fields = {operation, job_id:job.id || ''};
      const add = form => new FormData(form).forEach((value, key) => { fields[key] = value; });
      if (operation === 'save') add(q('[data-ga4-config]'));
      if (operation === 'start' || operation === 'preview') add(q('[data-ga4-import]'));
      if (operation === 'preview') { fields.kind = q('[data-ga4-kind]').value; fields.offset = String(offset); }
      return fields;
    }

    async function request(operation) {
      if (busy || dead) return;
      if (!setup.nonce) { failure = 'Accès réservé aux administrateurs disposant du droit « Google Analytics 4 ».'; host.innerHTML = '<div class="empty-state al-error">'+icon('lock')+'<strong>Google Analytics 4 indisponible</strong><p>'+esc(failure)+'</p></div>'; return failure; }
      clearTimeout(timer);
      const fields = ready ? values(operation) : {operation, job_id:''};
      busy = true; controls();
      inflight = new AbortController();
      try {
        const data = await transport().read(ACTION, fields, inflight.signal, 'POST', {nonce:setup.nonce, object:true, messages, write:WRITES.includes(operation), timeout:operation === 'test' ? 90000 : 35000});
        if (dead) return;
        if (!ready) say('');
        ready = true; failure = ''; render(data, operation);
      } catch (error) {
        if (dead) return;
        const text = error.name === 'AbortError' ? 'Délai dépassé. La prochaine vérification récupérera l’état du serveur.' : (error.message || messages.failed);
        if (!ready) { failure = text; host.innerHTML = '<div class="empty-state al-error">'+icon('triangle-exclamation')+'<strong>Google Analytics 4 indisponible</strong><p>'+esc(text)+'</p><button type="button" class="button" data-ga4-retry>Réessayer</button></div>'; }
        else say(text, true);
      } finally {
        inflight = null;
        if (!dead) {
          busy = false; controls();
          if (ready) timer = setTimeout(() => request('status'), job.active ? 5000 : 20000);
        }
      }
      return failure;
    }

    on('submit', event => {
      event.preventDefault();
      if (event.target.matches('[data-ga4-config]')) void request('save');
      else if (event.target.matches('[data-ga4-import]')) void request('start');
    });
    on('click', event => {
      const button = event.target.closest('button');
      if (!button || !host.contains(button) || button.disabled) return;
      if (button.matches('[data-ga4-retry]')) { host.innerHTML = '<div class="al-loading" role="status" aria-busy="true">Lecture de Google Analytics 4…</div>'; void request('status'); }
      else if (button.matches('[data-ga4-op]')) void request(button.dataset.ga4Op);
      else if (button.matches('[data-ga4-preview]')) { offset = 0; void request('preview'); }
      else if (button.matches('[data-ga4-page]')) { offset = Math.max(0, offset + Number(button.dataset.ga4Page) * PAGE); void request('preview'); }
    });
    on('change', event => { if (event.target.matches('[data-ga4-kind]')) { offset = 0; total = 0; controls(); } });

    host.innerHTML = '<div class="al-loading" role="status" aria-busy="true">Lecture de Google Analytics 4…</div>';
    const ready$ = request('status');
    return {ready:ready$, busy:() => busy, destroy() { dead = true; clearTimeout(timer); events.abort(); inflight?.abort(); }};
  }

  window.TriplanNextGa4Loader = {mount};
})();
