/* « Tâches planifiées » (#668): the classic /CRM/cron-audit page. The summary (eight counters, warnings flagged), the
   job registry (planning, queue state and next run, latest execution, manual test; parameters, logic, logs, source
   files, notes and queued arguments behind « Détails »), the WP-Cron and Action Scheduler queues and the execution
   history, 50 lines a page. Read through triplan_next_cron_audit (what the classic template prints from the unchanged
   ScheduledJobsAudit::snapshot()), once at mount and again after a run, never polled. « Exécuter » (a registry job) and
   « Tester » (a copy of a queued action) call the classic run_scheduled_action_now action unchanged, after a
   confirmation; only administrators pass it (canRun). A queued or uncertain run keeps its button locked: an uncertain
   result is never retried blindly. */
(() => {
  'use strict';
  const ACTION = 'triplan_next_cron_audit';
  const RUN = 'run_scheduled_action_now';
  const PAGE = 50;
  const TONES = {success:['is-success', 'circle-check'], info:['is-info', 'clock'], warning:['is-warning', 'triangle-exclamation'],
    danger:['is-danger', 'circle-xmark'], muted:['is-muted', 'circle-minus']};
  // The classic $statusMeta, in accented French.
  const STATUSES = {success:['Succès', 'success'], accepted:['Accepté', 'success'], sending:['Envoi en cours', 'info'], sent:['Envoyé', 'info'],
    delivered:['Livré', 'success'], read:['Lu', 'success'], incoming:['Entrant', 'info'], deleted:['Supprimé', 'muted'], partial:['Partiel', 'warning'],
    failed:['Échec', 'danger'], running:['En cours', 'info'], skipped:['Ignoré', 'muted'], queued:['En file', 'info'], pending:['En attente', 'info'],
    'in-progress':['En cours', 'info'], scheduled:['Planifié', 'info'], empty:['File vide', 'muted'], external:['Externe', 'warning'], manual:['Manuel', 'muted'],
    disabled:['Désactivé', 'muted'], not_available:['Indisponible', 'warning'], request:['Requête', 'info']};
  // The classic $schedulerLabel.
  const SCHEDULERS = {server_cron:'Cron serveur', action_scheduler:'Action Scheduler', wp_cron:'WP-Cron', crm_manual:'Action CRM manuelle',
    legacy_disabled:'Legacy désactivé', server_cron_fallback:'Fallback cron serveur', request_shutdown:'Fin de requête', github_actions:'GitHub Actions'};
  // The classic summary: label and the tone of its value.
  const METRICS = [['documented_jobs', 'Jobs documentés', () => ''], ['pending_actions', 'Actions en attente', n => n > 0 ? 'info' : 'success'],
    ['wp_cron_events', 'Événements WP-Cron', () => ''], ['action_scheduler_events', 'Actions AS visibles', () => ''],
    ['failures_24h', 'Échecs 24 h', n => n > 0 ? 'warning' : 'success'], ['stale_running', 'Exécutions bloquées', n => n > 0 ? 'danger' : 'success'],
    ['failed_actions', 'Actions AS en échec', n => n > 0 ? 'danger' : 'success'], ['overdue_actions', 'Actions AS en retard', n => n > 0 ? 'warning' : 'success']];
  const RUNS = {job:['play', 'Exécuter'], pending:['flask', 'Tester']};
  const REAL = 'Le vrai hook s’exécute dans une nouvelle action Action Scheduler (groupe triplan-manual) ; la planification d’origine ne change pas.';
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
  const sel = value => String(value).replace(/["\\]/g, '\\$&');
  const icon = name => '<i class="fa-solid fa-'+name+'" aria-hidden="true"></i>';
  const numbers = new Intl.NumberFormat('fr-FR');
  const plural = (count, one, many) => numbers.format(count)+' '+(count > 1 ? many : one);
  const capital = text => text.charAt(0).toUpperCase()+text.slice(1);
  const code = value => '<code>'+esc(value)+'</code>';
  const none = '<span class="ca-muted">—</span>';
  const text = value => value ? esc(value) : none;
  const list = value => Array.isArray(value) ? value.filter(item => item && typeof item === 'object') : [];
  const messages = {session:'Session indisponible. Rechargez la page pour vous reconnecter.', offline:'Connexion impossible. Réessayez.',
    invalid:'Réponse invalide ou session expirée. Rechargez la page.', denied:'Accès refusé ou session expirée. Rechargez la page.', failed:'Tâches planifiées indisponibles. Réessayez.'};
  const runMessages = {...messages, denied:'Accès réservé aux administrateurs.', failed:'La mise en file de l’action a échoué.',
    uncertain:'Résultat inconnu : l’action a peut-être été mise en file. Vérifiez l’historique avant de relancer.'};

  function badge(status) {
    const [label, tone] = STATUSES[status] || [status ? capital(String(status)) : 'Inconnu', 'muted'];
    const [tag, symbol] = TONES[tone];
    return '<span class="badge ca-badge '+tag+'">'+icon(symbol)+esc(label)+'</span>';
  }
  const scheduler = key => SCHEDULERS[key] || (key ? capital(String(key).replace(/_/g, ' ')) : '');

  function mount(host, options = {}) {
    const transport = () => options.transport || window.CrmNextTransport;
    const confirm = options.confirm || (spec => window.CrmConfirm.open(spec));
    const notice = options.notice || (() => {});
    const events = new AbortController(), on = (type, handler) => host.addEventListener(type, handler, {signal:events.signal});
    const q = selector => host.querySelector(selector);
    const open = new Set(), pages = {wpCron:0, actionScheduler:0, logs:0}, outcomes = new Map();
    let data = null, failure = '', reading = null, running = '', dead = false;
    // A queued or uncertain run stays locked; a confirmed refusal may be tried again.
    const locked = token => ['queued', 'uncertain'].includes(outcomes.get(token)?.state);

    function header() {
      return '<header class="al-head ca-head"><div><p class="al-eyebrow">'+icon('gears')+'Paramètres développeur</p><h1>Tâches planifiées</h1>'
        +'<p>Crons serveur, jobs Action Scheduler et événements WP-Cron : planification, files d’attente et historique des exécutions.</p>'
        +(data && !data.canRun ? '<p class="ca-readonly" role="note">'+icon('lock')+'Lecture seule : seuls les administrateurs exécutent ou testent un job.</p>' : '')+'</div>'
        +'<div class="al-actions ca-links page-toolbar">'+(data ? '<button type="button" class="button" data-ca-jump data-ca-focus="jump">'+icon('list-check')+'<span>Historique</span></button>' : '')
        +(options.whatsappUrl ? '<a class="button" href="'+esc(options.whatsappUrl)+'"><i class="fa-brands fa-whatsapp" aria-hidden="true"></i><span>Gestion WhatsApp</span></a>' : '')
        +'</div></header>';
    }

    function skeleton() {
      const bar = width => '<span class="skeleton-bar" style="width:'+width+'"></span>';
      return '<section class="card al-card" aria-hidden="true"><dl class="al-metrics">'+METRICS.map(() => '<div><dt>'+bar('70%')+'</dt><dd>'+bar('30%')+'</dd></div>').join('')+'</dl></section>'
        +'<section class="card al-card" aria-hidden="true"><div class="al-card-head"><h2>Jobs Triplan</h2></div><div class="ca-table-wrap"><table class="ca-table"><tbody>'
        +[0, 1, 2, 3, 4].map(() => '<tr>'+['60%', '50%', '40%', '45%', '30%'].map(width => '<td>'+bar(width)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div></section>'
        +'<p class="visually-hidden" role="status">Chargement des tâches planifiées…</p>';
    }

    function metrics() {
      return '<section class="card al-card" aria-labelledby="ca-summary-title"><h2 id="ca-summary-title" class="visually-hidden">Résumé</h2><dl class="al-metrics ca-metrics">'
        +METRICS.map(([key, label, toneOf]) => {
          const count = Number(data.metrics[key]) || 0, tone = toneOf(count), flag = tone === 'warning' || tone === 'danger';
          return '<div'+(tone ? ' class="'+TONES[tone][0]+'"' : '')+'><dt>'+(flag ? icon(TONES[tone][1]) : '')+esc(label)+'</dt><dd>'+numbers.format(count)+'</dd></div>';
        }).join('')+'</dl></section>';
    }

    function runControl(token) {
      const [symbol, label] = RUNS[token.slice(0, token.indexOf(':'))] || RUNS.job, outcome = outcomes.get(token), busy = running === token;
      const [shown, caption] = busy ? ['hourglass-half', 'Mise en file…'] : outcome?.state === 'queued' ? ['check', 'En file'] : outcome?.state === 'uncertain' ? ['circle-question', 'À vérifier'] : [symbol, label];
      return '<div class="ca-run-wrap" data-ca-run-wrap="'+esc(token)+'"><button type="button" class="button ca-run" data-ca-run="'+esc(token)+'" data-ca-focus="run:'+esc(token)+'"'
        +' aria-disabled="'+(!!running || locked(token))+'"'+(busy ? ' aria-busy="true"' : '')+'>'+icon(shown)+'<span>'+caption+'</span></button>'
        +(outcome ? '<small class="ca-outcome is-'+outcome.state+'">'+esc(outcome.text)+'</small>' : '')+'</div>';
    }

    const reserved = '<span class="ca-muted">'+icon('lock')+' Réservé aux administrateurs</span>';

    function jobTest(job) {
      const manual = job.manual || {};
      if (manual.mode === 'job') return data.canRun ? runControl('job:'+job.key) : reserved;
      if (manual.mode === 'clone') return '<span class="ca-muted">Test disponible sur une action en file.</span>';
      return '<span class="ca-protected">'+icon('lock')+'Protégé</span>'+(manual.description ? '<small>'+esc(manual.description)+'</small>' : '');
    }

    function details(job) {
      const runtime = job.runtime || {}, rows = [];
      const parameters = list(job.parameters);
      rows.push(['Paramètres', parameters.length ? '<ul class="ca-params">'+parameters.map(item => '<li>'+code(item.name)+(item.description ? ' '+esc(item.description) : '')+'</li>').join('')+'</ul>' : 'Aucun', 'ca-wide']);
      rows.push(['Logique', text(job.logic), 'ca-wide']);
      if (job.logs) rows.push(['Journaux', esc(job.logs)]);
      if (Array.isArray(job.sources) && job.sources.length) rows.push(['Fichiers source', '<span class="ca-codes">'+job.sources.map(code).join('')+'</span>']);
      if (job.notes) rows.push(['Notes', esc(job.notes), 'ca-wide']);
      if (Array.isArray(runtime.samples) && runtime.samples.length) rows.push(['Arguments en file', '<span class="ca-codes">'+runtime.samples.map(sample => sample ? code(sample) : none).join('')+'</span>', 'ca-wide']);
      return '<dl class="workspace-facts ca-facts">'+rows.map(([label, value, wide]) => '<div'+(wide ? ' class="'+wide+'"' : '')+'><dt>'+label+'</dt><dd>'+value+'</dd></div>').join('')+'</dl>';
    }

    function jobRows(job) {
      const id = 'ca-job-'+String(job.key).replace(/[^A-Za-z0-9_-]/g, '-'), expanded = open.has(job.key), runtime = job.runtime || {}, latest = job.latest;
      const pending = typeof runtime.pending === 'number' ? '<small>'+numbers.format(runtime.pending)+(runtime.capped ? '+' : '')+' en attente</small>' : '';
      return '<tr>'
        +'<th scope="row" data-label="Job" class="ca-job"><strong>'+esc(job.label || job.key)+'</strong>'+code(job.key)+(job.hook ? code(job.hook) : '')+(job.owner ? '<small>'+esc(job.owner)+'</small>' : '')
        +'<button type="button" class="ca-toggle" aria-expanded="'+expanded+'" aria-controls="'+id+'" data-ca-toggle="'+esc(job.key)+'" data-ca-focus="toggle:'+esc(job.key)+'">'
        +icon('chevron-down')+'<span>Détails</span></button></th>'
        +'<td data-label="Planification"><span class="badge ca-badge is-info">'+esc(scheduler(job.scheduler) || '—')+'</span><small>'+esc(job.cadence || '—')+'</small></td>'
        +'<td data-label="État">'+badge(runtime.status)+'<small>'+esc(runtime.next ? 'Prochaine : '+runtime.next : (runtime.message || '—'))+'</small>'+pending+'</td>'
        +'<td data-label="Dernière exécution">'+(latest ? badge(latest.status)+'<small>'+esc(latest.started || '—')+'</small><small>'
          +plural(Number(latest.success) || 0, 'succès', 'succès')+' / '+plural(Number(latest.failed) || 0, 'échec', 'échecs')+'</small>'
          : '<span class="badge ca-badge is-muted">'+icon('circle-minus')+'Sans historique</span>')+'</td>'
        +'<td data-label="Test" class="ca-test">'+jobTest(job)+'</td></tr>'
        +'<tr class="ca-detail" id="'+id+'"'+(expanded ? '' : ' hidden')+'><td colspan="5">'+details(job)+'</td></tr>';
    }

    function head(name, title, intro, count) {
      return '<div class="ca-card-head"><div class="al-card-head"><h2 id="ca-'+name+'-title" tabindex="-1">'+title+'</h2>'+(intro ? '<p>'+intro+'</p>' : '')+'</div>'
        +'<span class="ca-count">'+count+'</span></div>';
    }

    function registry() {
      const jobs = data.jobs;
      return '<section class="card al-card" aria-labelledby="ca-jobs-title" data-ca-section="jobs">'
        +head('jobs', 'Jobs Triplan', 'Déclencheur, état de la file, dernière exécution et test manuel de chaque job du registre.', plural(jobs.length, 'job', 'jobs'))
        +'<div class="ca-table-wrap"><table class="ca-table ca-jobs"><thead><tr><th scope="col">Job</th><th scope="col">Planification</th><th scope="col">État</th>'
        +'<th scope="col">Dernière exécution</th><th scope="col">Test</th></tr></thead><tbody>'
        +(jobs.length ? jobs.map(jobRows).join('') : '<tr><td class="ca-empty" colspan="5">Aucun job documenté.</td></tr>')+'</tbody></table></div></section>';
    }

    function pager(name, page, last, total) {
      const from = page * PAGE + 1, to = Math.min(total, (page + 1) * PAGE);
      return '<div class="al-actions al-pager ca-pager"><p class="ca-range">'+numbers.format(from)+'–'+numbers.format(to)+' sur '+numbers.format(total)+'</p>'
        +'<button type="button" class="button" data-ca-page="'+name+'" data-ca-step="-1" data-ca-focus="page:'+name+':-1"'+(page === 0 ? ' disabled' : '')+'>'+icon('chevron-left')+'<span>Précédent</span></button>'
        +'<button type="button" class="button" data-ca-page="'+name+'" data-ca-step="1" data-ca-focus="page:'+name+':1"'+(page >= last ? ' disabled' : '')+'><span>Suivant</span>'+icon('chevron-right')+'</button></div>';
    }

    /** One paged queue or history card: its rows, 50 a page. */
    function table(name) {
      const spec = {
        wpCron:['Runtime WP-Cron', 'Événements actuellement déclarés dans la file WordPress.', ['Prochaine', 'Hook', 'Planification', 'Paramètres'], 'Aucun événement WP-Cron détecté.',
          row => '<tr><td data-label="Prochaine">'+text(row.next)+'</td><th scope="row" data-label="Hook">'+code(row.hook)+'</th>'
            +'<td data-label="Planification">'+esc(row.schedule || 'single')+(row.interval ? '<small>'+numbers.format(row.interval)+' s</small>' : '')+'</td>'
            +'<td data-label="Paramètres" class="ca-diag">'+text(row.args)+'</td></tr>', count => plural(count, 'ligne', 'lignes')],
        actionScheduler:['Runtime Action Scheduler', 'Actions en attente, en cours ou en échec. « Tester » crée une copie immédiate sans toucher à la ligne d’origine.',
          ['Prochaine', 'Statut', 'Action', 'Groupe', 'Paramètres', 'Test'], 'Aucune action Action Scheduler visible.',
          row => '<tr><td data-label="Prochaine">'+text(row.next)+'</td><td data-label="Statut">'+badge(row.status)+'</td>'
            +'<th scope="row" data-label="Action">'+(row.hook ? code(row.hook) : '')+'<small>#'+esc(row.id)+'</small></th><td data-label="Groupe">'+text(row.group)+'</td>'
            +'<td data-label="Paramètres" class="ca-diag">'+text(row.args)+'</td>'
            +'<td data-label="Test" class="ca-test">'+(row.canClone ? (data.canRun ? runControl('pending:'+row.id) : reserved) : none)+'</td></tr>', count => plural(count, 'action', 'actions')],
        logs:['Historique des exécutions', 'Une exécution restée « En cours » plus de 15 minutes compte comme bloquée.',
          ['Début', 'Action', 'Planificateur', 'Statut', 'Succès / échecs', 'Durée', 'Diagnostic'], 'Aucune exécution enregistrée pour le moment.',
          row => '<tr><td data-label="Début">'+text(row.started)+'</td><th scope="row" data-label="Action">'+code(row.action)+'</th>'
            +'<td data-label="Planificateur">'+text(scheduler(row.scheduler))+'</td><td data-label="Statut">'+badge(row.status)+'</td>'
            +'<td data-label="Succès / échecs" class="is-number">'+numbers.format(Number(row.success) || 0)+' / '+numbers.format(Number(row.failed) || 0)+'</td>'
            +'<td data-label="Durée" class="is-number">'+text(row.duration)+'</td><td data-label="Diagnostic" class="ca-diag">'+text(row.diagnostic)+'</td></tr>', count => plural(count, 'ligne', 'lignes')],
      }[name];
      const [title, intro, heads, empty, row, count] = spec, rows = data[name], last = Math.max(0, Math.ceil(rows.length / PAGE) - 1);
      const page = pages[name] = Math.min(pages[name], last);
      return '<section class="card al-card" aria-labelledby="ca-'+name+'-title" data-ca-section="'+name+'">'+head(name, title, intro, count(rows.length))
        +'<div class="ca-table-wrap"><table class="ca-table ca-'+name+'"><thead><tr>'+heads.map(label => '<th scope="col">'+label+'</th>').join('')+'</tr></thead><tbody>'
        +(rows.length ? rows.slice(page * PAGE, (page + 1) * PAGE).map(row).join('') : '<tr><td class="ca-empty" colspan="'+heads.length+'">'+empty+'</td></tr>')
        +'</tbody></table></div>'+(rows.length > PAGE ? pager(name, page, last, rows.length) : '')+'</section>';
    }

    // Redraws keep the page's scroll and the focused control (by its data-ca-focus); a disabled pager button hands focus to its neighbour.
    function focused() {
      const element = document.activeElement;
      return element && host.contains(element) ? element.dataset?.caFocus || '' : '';
    }
    function restore(key) {
      if (!key) return;
      let element = q('[data-ca-focus="'+sel(key)+'"]');
      if (element?.disabled) element = element.parentElement.querySelector('button:not(:disabled)');
      element?.focus({preventScroll:true});
    }

    function paint() {
      if (dead) return;
      const key = focused();
      let frame = q('[data-ca-page]');
      if (!frame) { host.innerHTML = '<div class="al-page ca-page" data-ca-page></div>'; frame = q('[data-ca-page]'); }
      const top = frame.scrollTop;
      frame.setAttribute('aria-busy', String(!data && !failure));
      frame.innerHTML = header()+(data ? metrics()+registry()+table('wpCron')+table('actionScheduler')+table('logs')
        : failure ? '<div class="card empty-state ca-error">'+icon('triangle-exclamation')+'<strong>Tâches planifiées indisponibles</strong><p>'+esc(failure)+'</p>'
          +'<button type="button" class="button" data-ca-retry data-ca-focus="retry">'+icon('rotate-right')+'<span>Réessayer</span></button></div>' : skeleton());
      frame.scrollTop = top;
      restore(key);
    }

    function repaint(name) {
      const section = q('[data-ca-section="'+name+'"]');
      if (!section) return;
      const key = focused();
      section.outerHTML = table(name);
      restore(key);
    }

    // A run's button and its result line, in place; every other run button follows the lock.
    function paintRun(token) {
      const key = focused();
      host.querySelectorAll('[data-ca-run-wrap="'+sel(token)+'"]').forEach(wrap => { wrap.outerHTML = runControl(token); });
      host.querySelectorAll('[data-ca-run]').forEach(button => button.setAttribute('aria-disabled', String(!!running || locked(button.dataset.caRun))));
      restore(key);
    }

    async function load(quiet = false) {
      if (dead) return;
      reading?.abort();
      const request = reading = new AbortController();
      if (!quiet) { failure = ''; if (!data) paint(); }
      try {
        const next = await transport().read(ACTION, {operation:'read'}, request.signal, 'POST', {object:true, messages, timeout:60000});
        if (dead || reading !== request) return;
        data = {canRun:!!next.canRun, metrics:next.metrics && typeof next.metrics === 'object' ? next.metrics : {}, jobs:list(next.jobs),
          wpCron:list(next.wpCron), actionScheduler:list(next.actionScheduler), logs:list(next.logs)};
        failure = '';
      } catch (error) {
        if (dead || reading !== request) return;
        const message = error.name === 'AbortError' ? 'Délai dépassé. Réessayez.' : (error.message || messages.failed);
        if (data) notice('Actualisation des tâches planifiées impossible : '+message);
        else failure = message;
      }
      if (dead || reading !== request) return;
      reading = null;
      paint();
    }

    function spec(token) {
      const split = token.indexOf(':'), mode = token.slice(0, split), ref = token.slice(split + 1);
      if (mode === 'job') {
        const job = data.jobs.find(item => item.key === ref && item.manual?.mode === 'job');
        return job && {values:{mode:'job', action_key:job.key}, confirm:{title:'Exécuter « '+(job.label || job.key)+' » maintenant ?', confirmLabel:'Exécuter',
          message:(job.manual.description || 'Lancer ce job maintenant ?')+' '+REAL, details:[{label:'Job', value:job.key}, {label:'Hook', value:job.hook || '—'}]}};
      }
      const event = data.actionScheduler.find(item => String(item.id) === ref && item.canClone);
      return event && {values:{mode:'pending', action_id:String(event.id)}, confirm:{title:'Tester une copie de l’action #'+event.id+' ?', confirmLabel:'Tester',
        message:(event.description || 'Exécuter une copie de cette action maintenant ?')+' '+REAL, details:[{label:'Action', value:event.hook || '—'}, {label:'Paramètres', value:event.args || '—'}]}};
    }

    async function run(token) {
      if (!data?.canRun || running || locked(token) || dead) return;
      const request = spec(token);
      if (!request || !(await confirm(request.confirm)) || dead || running || locked(token)) return;
      running = token;
      paintRun(token);
      let refresh = false;
      try {
        const result = await transport().read(RUN, request.values, undefined, 'POST', {write:true, object:true, timeout:30000, messages:runMessages});
        if (dead) return;
        const id = Number(result.action_id) || 0;
        const message = String(result.message || 'Action mise en file.')+(id > 0 ? ' Action Scheduler #'+id+'.' : '');
        outcomes.set(token, {state:'queued', text:message});
        notice(message);
        refresh = true;
      } catch (error) {
        if (dead) return;
        if (error.uncertain) { outcomes.set(token, {state:'uncertain', text:runMessages.uncertain}); refresh = true; }
        else outcomes.set(token, {state:'failed', text:error.message || runMessages.failed});
        notice(outcomes.get(token).text);
      } finally {
        if (!dead) { running = ''; paintRun(token); }
      }
      // The new dispatch line and the queued copy appear in the history and the queue.
      if (refresh) await load(true);
    }

    function toggle(button) {
      const key = button.dataset.caToggle, row = host.querySelector('#'+button.getAttribute('aria-controls'));
      if (open.has(key)) open.delete(key); else open.add(key);
      button.setAttribute('aria-expanded', String(open.has(key)));
      if (row) row.hidden = !open.has(key);
    }

    on('click', event => {
      const control = event.target.closest('button');
      if (!control || !host.contains(control)) return;
      if (control.matches('[data-ca-retry]')) { void load(); return; }
      if (control.matches('[data-ca-toggle]')) { toggle(control); return; }
      if (control.matches('[data-ca-jump]')) {
        q('[data-ca-section="logs"]')?.scrollIntoView({block:'start'});
        q('#ca-logs-title')?.focus({preventScroll:true});
        return;
      }
      if (control.matches('[data-ca-page]')) {
        const name = control.dataset.caPage;
        if (name in pages) { pages[name] = Math.max(0, pages[name] + Number(control.dataset.caStep)); repaint(name); }
        return;
      }
      if (control.matches('[data-ca-run]') && control.getAttribute('aria-disabled') !== 'true') void run(control.dataset.caRun);
    });

    const ready = load();
    return {ready, busy:() => !!(reading || running), destroy() { dead = true; events.abort(); reading?.abort(); }};
  }

  window.TriplanNextCronAudit = {mount};
})();
