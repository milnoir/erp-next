/* « Chargeur de campagnes Meta » (#666 part 2): the classic /CRM/meta-campaign-loader page. One saved Marketing API key
   is chosen (keys to complete are listed but disabled; the primary key is marked), then the daily spend of every
   campaign the key reaches is completed up to yesterday, without changing the days already present. The report runs
   in the background, one page per step: the page shows its progress and can stop it. Every operation is the classic
   triplan_meta_campaign_loader action (status, start, cancel) with its own nonce, which the shell gives on this page
   only (TriplanNextConfig.metaLoader); the classic action checks the administrator and the right again. The state is
   read again every 5 s while a load runs, every 15 s otherwise. */
(() => {
  'use strict';
  const ACTION = 'triplan_meta_campaign_loader';
  const METRICS = [['processed', 'Lignes examinées'], ['inserted', 'Lignes importées'], ['skipped', 'Déjà présentes'], ['campaigns', 'Campagnes']];
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
  const icon = (name, family = 'solid') => '<i class="fa-'+family+' fa-'+name+'" aria-hidden="true"></i>';
  const count = value => (Number(value) || 0).toLocaleString('fr-FR');
  const messages = {session:'Session indisponible. Rechargez la page pour vous reconnecter.', offline:'Connexion interrompue. Nouvelle vérification dans quelques secondes.',
    invalid:'Réponse invalide ou session expirée. Rechargez la page.', denied:'Accès refusé ou session expirée. Rechargez la page.', failed:'Impossible de lire la progression.',
    uncertain:'Résultat inconnu. La progression sera vérifiée à nouveau.'};
  const optionLabel = profile => profile.label+' · '+profile.account_id+(profile.primary ? ' · Principale' : '')+(!profile.configured ? ' · À compléter' : '');

  function mount(host, options = {}) {
    const transport = () => options.transport || window.CrmNextTransport;
    const setup = options.config || {};
    const events = new AbortController(), on = (type, handler) => host.addEventListener(type, handler, {signal:events.signal});
    const q = selector => host.querySelector(selector);
    let job = {}, busy = false, ready = false, timer = 0, dead = false, inflight = null, failure = '';

    function shell() {
      return '<div class="al-page"><header class="al-head"><p class="al-eyebrow">'+icon('meta', 'brands')+'Paramètres développeur</p><h1>Chargeur de campagnes Meta</h1>'
        +'<p>Complétez les dépenses quotidiennes de vos campagnes, sans modifier les journées déjà présentes.</p></header>'
        +'<section class="card al-card" aria-labelledby="meta-loader-config-title"><div class="al-card-head"><h2 id="meta-loader-config-title">Charger l’historique disponible</h2>'
        +'<p>Toutes les campagnes accessibles à la clé sélectionnée, jusqu’à hier dans le fuseau du compte. La période disponible dépend de l’historique conservé par Meta.</p></div>'
        +'<form class="al-form" data-meta-form novalidate><div class="al-grid"><label class="field al-wide">Clé Marketing API enregistrée'
        +'<select name="profile_id" data-meta-profile><option value="">Choisir une clé Meta</option></select></label></div>'
        +'<div class="al-actions"><button type="submit" class="button primary" data-meta-start disabled>'+icon('download')+'<span>Charger les données manquantes</span></button>'
        +'<button type="button" class="button is-danger" data-meta-cancel hidden>'+icon('stop')+'<span>Arrêter</span></button>'
        +'<a class="al-link" href="'+esc(setup.keysUrl || '/CRM/api-keys?tab=meta')+'">'+icon('key')+'<span>Gérer les clés Meta et la clé principale</span></a></div></form></section>'
        +'<p class="al-notice is-error" data-meta-error role="alert" hidden></p>'
        +'<section class="card al-card" aria-labelledby="meta-loader-progress-title"><div class="al-card-head"><h2 id="meta-loader-progress-title">Progression du chargement</h2></div>'
        +'<div class="al-progress"><p data-meta-message role="status" aria-live="polite">Lecture de la dernière progression…</p><p class="al-meta" data-meta-context></p>'
        +'<label class="al-meta" data-meta-progress-label for="meta-loader-progress" hidden>Préparation du rapport Meta</label>'
        +'<progress id="meta-loader-progress" data-meta-progress max="100" value="0" hidden></progress></div>'
        +'<dl class="al-metrics">'+METRICS.map(([key, label]) => '<div><dt>'+esc(label)+'</dt><dd data-meta-count="'+key+'">0</dd></div>').join('')+'</dl>'
        +'<p class="al-meta" data-meta-period></p>'
        +'<p class="al-meta">Le chargement continue en arrière-plan. Vous pouvez quitter cette page ou relancer un import terminé : seules les journées manquantes seront ajoutées.</p></section></div>';
    }

    function controls() {
      const select = q('[data-meta-profile]');
      if (!select) return;
      select.disabled = busy || !!job.active;
      q('[data-meta-start]').disabled = !ready || busy || !!job.active || !select.value;
      q('[data-meta-cancel]').hidden = !job.active;
      q('[data-meta-cancel]').disabled = busy;
      q('.al-page').setAttribute('aria-busy', String(busy));
    }

    function render(data) {
      if (!q('[data-meta-profile]')) host.innerHTML = shell();
      job = data.job || {};
      const select = q('[data-meta-profile]');
      if (Array.isArray(data.profiles)) {
        const selected = select.value;
        select.innerHTML = '<option value="">Choisir une clé Meta</option>'+data.profiles.map(profile => '<option value="'+esc(profile.id)+'"'+(profile.configured ? '' : ' disabled')+'>'+esc(optionLabel(profile))+'</option>').join('');
        if ([...select.options].some(option => option.value === selected && !option.disabled)) select.value = selected;
      }
      q('[data-meta-message]').textContent = job.message || 'Aucun chargement lancé. Choisissez une clé pour commencer.';
      q('[data-meta-context]').textContent = job.label ? job.label+' · '+job.account_id+(job.created_at ? ' · Démarré le '+job.created_at : '') : '';
      host.querySelectorAll('[data-meta-count]').forEach(node => { node.textContent = count(job[node.dataset.metaCount]); });
      const progress = q('[data-meta-progress]'), label = q('[data-meta-progress-label]');
      progress.hidden = label.hidden = job.status !== 'waiting';
      progress.value = Number(job.percent) || 0;
      label.textContent = 'Préparation du rapport Meta : '+progress.value+' %';
      q('[data-meta-period]').textContent = job.first_date ? 'Journées examinées : '+job.first_date+' → '+job.last_date+(job.current_day_skipped ? '. Journée en cours ignorée : '+job.current_day_skipped+' ligne(s).' : '') : '';
    }

    async function request(operation) {
      if (busy || dead) return;
      if (!setup.nonce) { failure = 'Accès réservé aux administrateurs disposant du droit « Chargeur de campagnes Meta ».'; host.innerHTML = '<div class="empty-state al-error">'+icon('lock')+'<strong>Chargeur de campagnes Meta indisponible</strong><p>'+esc(failure)+'</p></div>'; return failure; }
      clearTimeout(timer);
      const fields = {operation, profile_id:q('[data-meta-profile]')?.value || '', job_id:job.id || ''};
      busy = true; controls();
      const error = q('[data-meta-error]'); if (error) error.hidden = true;
      inflight = new AbortController();
      try {
        const data = await transport().read(ACTION, fields, inflight.signal, 'POST', {nonce:setup.nonce, object:true, messages, write:operation !== 'status', timeout:30000});
        if (dead) return;
        ready = true; failure = ''; render(data);
      } catch (problem) {
        if (dead) return;
        const text = problem.name === 'AbortError' ? 'La connexion a pris trop de temps. La progression sera vérifiée à nouveau.' : (problem.message || messages.failed);
        if (!ready) { failure = text; host.innerHTML = '<div class="empty-state al-error">'+icon('triangle-exclamation')+'<strong>Chargeur de campagnes Meta indisponible</strong><p>'+esc(text)+'</p><button type="button" class="button" data-meta-retry>Réessayer</button></div>'; }
        else { const line = q('[data-meta-error]'); line.textContent = text; line.hidden = false; }
      } finally {
        inflight = null;
        if (!dead) {
          busy = false; controls();
          if (ready) timer = setTimeout(() => request('status'), job.active ? 5000 : 15000);
        }
      }
      return failure;
    }

    on('submit', event => { if (event.target.matches('[data-meta-form]')) { event.preventDefault(); if (!q('[data-meta-start]').disabled) void request('start'); } });
    on('change', event => { if (event.target.matches('[data-meta-profile]')) controls(); });
    on('click', event => {
      const button = event.target.closest('button');
      if (!button || !host.contains(button) || button.disabled) return;
      if (button.matches('[data-meta-cancel]')) void request('cancel');
      else if (button.matches('[data-meta-retry]')) { host.innerHTML = '<div class="al-loading" role="status" aria-busy="true">Lecture de la progression…</div>'; void request('status'); }
    });

    host.innerHTML = '<div class="al-loading" role="status" aria-busy="true">Lecture de la progression…</div>';
    const ready$ = request('status');
    return {ready:ready$, busy:() => busy, destroy() { dead = true; clearTimeout(timer); events.abort(); inflight?.abort(); }};
  }

  window.TriplanNextMetaLoader = {mount};
})();
