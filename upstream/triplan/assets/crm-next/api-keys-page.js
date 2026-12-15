/* « Clés API & intégrations » (#666 part 1): the classic /CRM/api-keys page. One tab per provider (the classic cards, in
   their order) and « Avis Google » (the Places settings and the reviews shown per level), all in one form saved at once
   like the classic page: CRM values win over config/secrets.php, a secret is never shown and a blank secret keeps the
   saved one, « Effacer » goes back to secrets.php. Meta's Marketing API keys are named keys with one primary key; the
   spending sync frequency and the customer audiences sit beside them; Payzone refunds test their saved credentials
   (classic triplan_test_payzone_connection). Reads and saves go through triplan_next_api_keys (read, save: the form
   as JSON, applied by ApiKeysAdmin::apply like the classic form); only administrators save, as on the classic page.
   ?tab= opens a tab and follows it. */
(() => {
  'use strict';
  const ACTION = 'triplan_next_api_keys';
  const REVIEWS = 'avis-google';
  const SOURCES = {option:['is-ok', 'CRM prioritaire'], secrets:['is-warn', 'secrets.php'], none:['is-none', 'non défini']};
  const ACCOUNT = /^(?:act_)?[0-9]{1,32}$/;
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
  const icon = (name, family = 'solid') => '<i class="fa-'+family+' fa-'+name+'" aria-hidden="true"></i>';
  const classes = value => String(value || '').split(/\s+/).filter(name => /^fa-[a-z0-9-]+$/.test(name)).join(' ');
  const safe = value => { if (!value) return ''; try { const url = new URL(value, location.href); return /^https?:$/.test(url.protocol) ? url.href : ''; } catch { return ''; } };
  const slug = name => String(name).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const numbers = new Intl.NumberFormat('fr-FR');
  const plural = (count, one, many) => numbers.format(count)+' '+(count > 1 ? many : one);
  const sel = value => String(value).replace(/["\\]/g, '\\$&');
  const randomId = () => 'key_'+(window.crypto?.randomUUID ? crypto.randomUUID().replace(/-/g, '') : Date.now().toString(36)+Math.random().toString(36).slice(2));
  const messages = {session:'Session indisponible. Rechargez la page pour vous reconnecter.', offline:'Connexion impossible. Réessayez.',
    invalid:'Réponse invalide ou session expirée. Rechargez la page.', denied:'Accès refusé ou session expirée. Rechargez la page.', failed:'Clés API indisponibles. Réessayez.',
    uncertain:'Résultat de l’enregistrement inconnu. Rechargez la page pour vérifier les valeurs avant de recommencer.'};

  function mount(host, options = {}) {
    const transport = () => options.transport || window.CrmNextTransport;
    const read = (operation, fields = {}, signal, extra = {}) => transport().read(ACTION, {operation, ...fields}, signal, 'POST', {object:true, messages, ...extra});
    const notice = options.notice || (() => {});
    const events = new AbortController(), on = (type, handler) => host.addEventListener(type, handler, {signal:events.signal});
    let data = null, failure = '', tab = '', reading = null, dead = false, saving = '', testing = false, saved = '', payzoneSaved = '';
    const q = selector => host.querySelector(selector);
    const tabs = () => [...(data?.providers || []).map(provider => [slug(provider.name), provider.name, provider.icon]), [REVIEWS, 'Avis Google', 'fa-solid fa-star']];
    const ro = () => data.canEdit ? '' : ' disabled';

    function fieldRow(field) {
      const id = 'ak-'+field.key.toLowerCase(), [tone, label] = SOURCES[field.source] || SOURCES.none, hints = [];
      let control;
      if (!field.editable) {
        control = '<p class="ak-readonly">'+(field.source === 'none' ? 'Non défini.' : field.secret ? 'Défini dans <code>secrets.php</code> · valeur masquée.' : '<code>'+esc(field.value)+'</code>')+'</p>';
      } else if (field.secret) {
        const placeholder = field.hasOption ? '•••••••• (valeur CRM active)' : field.hasFallback ? 'valeur de secours dans secrets.php' : 'non défini';
        control = '<input type="password" id="'+id+'" data-ak-key="'+esc(field.key)+'" data-ak-secret value="" autocomplete="new-password" spellcheck="false" placeholder="'+esc(placeholder)+'"'+ro()+'>'
          +(field.hasOption ? '<label class="ak-check ak-clear"><input type="checkbox" data-ak-clear="'+esc(field.key)+'"'+ro()+'><span>Effacer</span></label>' : '');
        hints.push(field.hasOption ? 'Laissez vide pour conserver la valeur CRM active. Effacez-la pour revenir à secrets.php.'
          : field.hasFallback ? 'Saisissez une valeur pour remplacer la valeur de secours de secrets.php.' : 'Saisissez la valeur fournie par le service concerné.');
      } else {
        control = '<input type="text" id="'+id+'" data-ak-key="'+esc(field.key)+'" value="'+esc(field.value)+'" autocomplete="off" spellcheck="false" placeholder="'+esc(field.placeholder)+'"'
          +(field.pattern ? ' data-ak-pattern="'+esc(field.pattern)+'" data-ak-title="'+esc(field.title || 'Format invalide.')+'"' : '')+(field.upper ? ' data-ak-upper autocapitalize="characters"' : '')+ro()+'>';
        if (field.hasOption && field.hasFallback) hints.push('La valeur CRM remplace actuellement la valeur de secours de secrets.php.');
        else if (!field.hasOption && field.hasFallback) hints.push('Valeur de secours active depuis secrets.php.');
      }
      if (field.note) hints.push(field.note);
      const labelTag = field.editable ? '<label for="'+id+'">'+esc(field.label)+'</label>' : '<span class="ak-label">'+esc(field.label)+'</span>';
      return '<div class="ak-field" data-ak-field="'+esc(field.key)+'"><div class="ak-field-label">'+labelTag+'<span class="ak-source '+tone+'">'+esc(label)+'</span></div>'
        +'<div class="ak-field-control">'+control+hints.map(hint => '<p class="field-hint">'+esc(hint)+'</p>').join('')
        +'<p class="ak-field-error" id="'+id+'-error" hidden></p></div></div>';
    }

    function nextRun(when, missing) {
      return when ? 'Prochaine exécution : '+when+'.' : missing;
    }

    function metaKey(key) {
      const id = esc(key.id);
      return '<fieldset class="ak-meta-key" data-ak-meta-key="'+id+'"'+(key.isNew ? ' data-ak-new' : '')+'><legend>'+esc(key.label || 'Nouvelle clé Marketing API')+'</legend>'
        +'<div class="ak-meta-fields"><label class="field"><span>Nom de la clé</span><input type="text" data-ak-meta="label" maxlength="120" value="'+esc(key.label)+'" placeholder="Ex. Compte principal" autocomplete="off"'+ro()+'></label>'
        +'<label class="field"><span>Compte publicitaire</span><input type="text" data-ak-meta="account_id" value="'+esc(key.account_id)+'" placeholder="act_123456789" autocomplete="off" spellcheck="false"'+ro()+'></label>'
        +'<label class="field"><span>Jeton Marketing API</span><input type="password" data-ak-meta="token" value="" autocomplete="new-password" spellcheck="false" placeholder="'
          +esc(key.configured ? 'Jeton enregistré — laisser vide pour conserver' : 'Jeton avec la permission ads_read')+'"'+ro()+'></label></div>'
        +'<div class="ak-meta-choices"><label class="ak-check"><input type="radio" name="ak-meta-primary" value="'+id+'"'+(key.primary ? ' checked' : '')+ro()+'><span>Clé principale — collecte automatique</span></label>'
        +'<label class="ak-check"><input type="checkbox" data-ak-meta-remove'+ro()+'><span>Retirer cette clé</span></label></div>'
        +'<p class="ak-field-error" hidden></p></fieldset>';
    }

    function metaContext() {
      const ads = data.metaAds || {}, audiences = data.audiences || {}, last = audiences.last;
      const counts = last?.ok ? ' · Anciens voyageurs : '+numbers.format(last.counts?.past_travellers || 0)+' · Clients inscrits : '+numbers.format(last.counts?.booked_customers || 0)+'.' : '';
      return '<div class="ak-context"><strong>'+icon('rotate')+'Synchronisation des dépenses</strong>'
        +'<label class="field ak-inline-field"><span>Fréquence</span><select data-ak-meta-frequency'+ro()+'>'+(ads.frequencies || []).map(item => '<option value="'+esc(item.key)+'"'+(item.key === ads.frequency ? ' selected' : '')+'>'+esc(item.label)+'</option>').join('')+'</select></label>'
        +'<p class="field-hint">Par défaut : quotidienne, avec reprise glissante des 30 derniers jours. '+esc(nextRun(ads.nextRun, 'Aucune prochaine exécution tant que les identifiants ne sont pas configurés.'))+'</p></div>'
        +'<div class="ak-context"><strong>'+icon('users')+'Audiences clients</strong>'
        +'<label class="ak-check"><input type="checkbox" data-ak-audiences'+(audiences.enabled ? ' checked' : '')+(audiences.production && data.canEdit ? '' : ' disabled')+'><span>Mettre à jour chaque jour les listes « Anciens voyageurs » et « Clients inscrits » dans Meta</span></label>'
        +'<p class="field-hint">'+(audiences.production ? '' : '<strong>Indisponible hors production : ce site remplacerait les listes réelles.</strong> ')
          +'Clients ayant accepté les communications marketing uniquement, envoyés chiffrés. Clé avec la permission ads_management.'
          +(last ? ' '+esc(last.ok ? 'Dernière mise à jour : '+last.at+counts : 'Échec le '+last.at+' : '+last.message) : '')
          +(audiences.scheduled ? ' '+esc(nextRun(audiences.nextRun, 'Aucune prochaine exécution tant que les identifiants ne sont pas configurés.')) : '')+'</p></div>'
        +'<div class="ak-meta-keys"><p class="ak-copy">Une seule clé principale alimente la collecte automatique. Toutes les clés enregistrées sont disponibles dans le <a href="'+esc(safe(data.links?.metaLoader))+'">chargeur de campagnes</a>.</p>'
        +'<div class="ak-meta-list" data-ak-meta-list>'+(ads.keys || []).map(metaKey).join('')+'</div>'
        +(data.canEdit ? '<button type="button" class="button" data-ak-meta-add>'+icon('plus')+'<span>Ajouter une clé Meta</span></button>' : '')
        +'<p class="field-hint">Les jetons restent masqués. Laissez le jeton vide pour conserver une clé existante. Les changements prennent effet après enregistrement. Retirer toutes les clés désactive la collecte Meta.</p></div>';
    }

    function context(section) {
      if (section.context === 'webhook') return '<div class="ak-context"><strong>URL du webhook Meta</strong><code class="ak-code">'+esc(data.webhookUrl)+'</code>'
        +'<p class="field-hint">Recopiez le Verify token ci-dessous dans Meta, laissez le certificat client désactivé, puis abonnez le champ <code>messages</code>.</p></div>';
      if (section.context === 'analytics') return '<div class="ak-context"><strong>'+icon('google', 'brands')+'Suivi du site public</strong>'
        +'<p class="field-hint">Le tag GA4 est chargé automatiquement. Les sessions administrateur et commercial restent exclues.</p></div>';
      if (section.context === 'meta-ads') return metaContext();
      return '';
    }

    function payzone() {
      if (!data.canEdit) return '';
      return '<div class="ak-context ak-payzone"><div class="ak-actions"><button type="button" class="button" data-ak-payzone>'+icon('plug')+'<span>Tester la connexion</span></button></div>'
        +'<p class="field-hint">Utilise les identifiants enregistrés. Enregistrez vos modifications avant de tester. Vérifie la connexion et l’authentification uniquement, sans paiement, remboursement ni modification de lead.</p>'
        +'<p class="ak-status" role="status" data-ak-payzone-status></p></div>';
    }

    function providerPanel(provider) {
      return '<header class="ak-provider-head"><span class="ak-provider-icon"><i class="'+esc(classes(provider.icon))+'" aria-hidden="true"></i></span><div><h2>'+esc(provider.name)+'</h2><p>'+esc(provider.description)+'</p></div>'
        +'<span class="ak-count">'+plural(provider.count, 'clé', 'clés')+'</span></header>'
        +provider.sections.map(section => '<section class="card ak-section"><div class="ak-section-head"><h3>'+esc(section.name)+'</h3>'+(section.description ? '<p>'+esc(section.description)+'</p>' : '')+'</div>'
          +context(section)+(section.fields.length ? '<div class="ak-fields">'+section.fields.map(fieldRow).join('')+'</div>' : '')+(section.context === 'payzone' ? payzone() : '')+'</section>').join('')
        +(provider.name === 'Google' ? '<p class="ak-copy ak-links"><a href="'+esc(safe(data.links?.ga4Loader))+'">'+icon('chart-line')+'Configurer les rapports GA4 et charger l’historique</a>'
          +' L’ID de mesure collecte les événements ; le chargeur utilise un compte de service en lecture seule. Les avis Google Places se règlent dans <button type="button" class="ak-text-button" data-ak-goto="'+REVIEWS+'">Avis Google</button>.</p>' : '');
    }

    function reviewStatus(status) {
      if (status.connected) {
        const parts = [plural(status.count, 'avis conservé', 'avis conservés')];
        if (status.rating > 0) parts.push('note '+status.rating.toFixed(1)+'/5');
        if (status.total > 0) parts.push(plural(status.total, 'avis Google', 'avis Google'));
        return ['is-ok', icon('circle-check')+'<strong>Connecté</strong> — '+esc(parts.join(' · '))];
      }
      return status.hasKey ? ['is-warn', '<strong>Clé configurée.</strong> Les avis seront récupérés par le prochain job planifié — ou cliquez « Enregistrer et tester les avis Google ».']
        : ['is-danger', '<strong>Aucune clé configurée.</strong> La section avis reste masquée tant que la clé n’est pas renseignée.'];
    }

    function scopes(reviews) {
      return [['site', 'Tout le site'], ['product_type:destination', 'Type · Voyages de groupe'], ['product_type:activity', 'Type · Activités'],
        ...(reviews.destinations || []).map(item => ['destination:'+item.id, 'Destination · '+item.title]), ...(reviews.activities || []).map(item => ['activity:'+item.id, 'Activité · '+item.title])];
    }

    function reviewsPanel() {
      const reviews = data.reviews || {}, status = reviews.status || {}, [tone, text] = reviewStatus(status), items = reviews.items || [];
      return '<header class="ak-provider-head"><span class="ak-provider-icon">'+icon('star')+'</span><div><h2>Avis Google</h2><p>Lieu, langue et statut de la connexion utilisée sur le site public ; avis du carrousel par niveau.</p></div></header>'
        +'<section class="card ak-section"><div class="ak-section-head"><h3>Avis Google Places</h3><p>L’API Places alimente le carrousel « Ils ont voyagé avec nous ». Le cache suit la fréquence de synchronisation configurée.</p></div>'
        +'<div class="ak-review-status '+tone+'"><p>'+text+'</p>'+(status.lastFetch ? '<span>Derniers avis récupérés : '+esc(status.lastFetch)+'</span>' : '')+'</div>'
        +'<div class="ak-fields">'
        +'<div class="ak-field"><div class="ak-field-label"><label for="ak-google-api-key">Clé Places dédiée (optionnelle)</label></div><div class="ak-field-control"><input type="text" id="ak-google-api-key" data-ak-review="google_api_key" value="'+esc(reviews.apiKey)+'" autocomplete="off" spellcheck="false"'+ro()+'><p class="field-hint">Laissez vide pour utiliser la clé Google centrale, avec secrets.php comme dernier recours.</p></div></div>'
        +'<div class="ak-field"><div class="ak-field-label"><label for="ak-google-place-id">Place ID</label></div><div class="ak-field-control"><input type="text" id="ak-google-place-id" data-ak-review="google_place_id" value="'+esc(reviews.placeId)+'" placeholder="'+esc(reviews.defaultPlaceId)+'" autocomplete="off" spellcheck="false"'+ro()+'><p class="field-hint">Identifiant du lieu Google. Vide = lieu Triplan par défaut.</p></div></div>'
        +'<div class="ak-field"><div class="ak-field-label"><span class="ak-label" id="ak-google-locale">Langue / Région</span></div><div class="ak-field-control"><div class="ak-locale" role="group" aria-labelledby="ak-google-locale">'
          +'<input type="text" data-ak-review="google_language" value="'+esc(reviews.language)+'" placeholder="fr" aria-label="Code langue" autocomplete="off"'+ro()+'><input type="text" data-ak-review="google_region" value="'+esc(reviews.region)+'" placeholder="MA" aria-label="Code pays" autocomplete="off"'+ro()+'></div>'
          +'<p class="field-hint">Code langue (ex. fr) et code pays (ex. MA). Vide = fr / MA.</p></div></div>'
        +'<div class="ak-field"><div class="ak-field-label"><label for="ak-google-frequency">Synchronisation</label></div><div class="ak-field-control"><select id="ak-google-frequency" data-ak-review="google_reviews_frequency"'+ro()+'>'
          +(reviews.frequencies || []).map(item => '<option value="'+esc(item.key)+'"'+(item.key === reviews.frequency ? ' selected' : '')+'>'+esc(item.label)+'</option>').join('')+'</select>'
          +'<p class="field-hint">Par défaut : hebdomadaire. Seuls les nouveaux avis 5 étoiles sont archivés. '+esc(nextRun(reviews.nextRun, 'Aucune prochaine exécution tant que la clé n’est pas configurée.'))+'</p></div></div>'
        +'</div></section>'
        +'<section class="card ak-section"><div class="ak-section-head ak-section-head-row"><div><h3>Sélection des avis affichés</h3><p>Choisissez les avis du carrousel au niveau du site, du type de produit, puis d’une destination ou activité précise.</p></div><span class="ak-count">'+plural(items.length, 'avis', 'avis')+'</span></div>'
        +'<div class="ak-curation-tools"><label class="field"><span>Niveau à configurer</span><select data-ak-scope'+(data.canEdit ? '' : ' disabled')+'>'+scopes(reviews).map(([key, label]) => '<option value="'+esc(key)+'">'+esc(label)+'</option>').join('')+'</select></label>'
        +'<p class="ak-status" role="status" data-ak-inheritance></p></div>'
        +(items.length ? '<fieldset class="ak-reviews"><legend>Avis disponibles</legend><p class="field-hint">Décochez tous les avis d’un niveau pour supprimer sa personnalisation et réactiver l’héritage.</p><div class="ak-review-grid">'
          +items.map(item => '<label class="ak-review"><input type="checkbox" data-ak-review-key value="'+esc(item.key)+'"'+ro()+'><span class="ak-review-body"><span class="ak-review-head"><strong>'+esc(item.author)+'</strong><span>'+icon('star')+esc(item.rating)+'/5</span></span>'
            +'<span class="ak-review-text">'+esc(item.excerpt)+'</span>'+(item.relative ? '<small>'+esc(item.relative)+'</small>' : '')+'</span></label>').join('')+'</div></fieldset>'
          : '<p class="ak-empty">'+icon('comments', 'regular')+'Lancez d’abord une synchronisation Google pour enregistrer des avis à sélectionner.</p>')
        +'</section>';
    }

    function inherited(scope) {
      const layers = data.reviews?.layers || {}, has = key => (layers[key] || []).length > 0;
      if (scope.startsWith('destination:')) { if (has('product_type:destination')) return 'Hérite actuellement de la sélection Voyages de groupe.'; if (has('site')) return 'Hérite actuellement de la sélection du site.'; }
      if (scope.startsWith('activity:')) { if (has('product_type:activity')) return 'Hérite actuellement de la sélection Activités.'; if (has('site')) return 'Hérite actuellement de la sélection du site.'; }
      if (scope.startsWith('product_type:') && has('site')) return 'Hérite actuellement de la sélection du site.';
      return scope === 'site' ? 'Aucune sélection globale : les avis enregistrés les plus récents restent affichés.'
        : 'Aucune sélection à ce niveau : les avis les plus récents restent le dernier niveau de secours.';
    }

    function loadScope() {
      const scope = q('[data-ak-scope]'), status = q('[data-ak-inheritance]');
      if (!scope || !status) return;
      const selected = new Set(data.reviews?.layers?.[scope.value] || []);
      host.querySelectorAll('[data-ak-review-key]').forEach(input => { input.checked = selected.has(input.value); });
      status.textContent = selected.size ? plural(selected.size, 'avis choisi', 'avis choisis')+' pour ce niveau.' : inherited(scope.value);
    }

    function describePending() {
      const status = q('[data-ak-inheritance]'), checked = host.querySelectorAll('[data-ak-review-key]:checked').length;
      if (status) status.textContent = checked ? plural(checked, 'avis sélectionné', 'avis sélectionnés')+' à ce niveau. Enregistrez pour appliquer ce choix.'
        : 'Aucun avis sélectionné. Enregistrer supprimera cette personnalisation et réactivera l’héritage.';
    }

    /** The form as the classic form posts it (CrmNextApiKeys::form). */
    function collect(mode) {
      const form = {keys:{}, keys_clear:{}, meta_keys_revision:data.metaAds?.revision || '', meta_profiles:{}, meta_primary:'', tp_google_action:mode};
      host.querySelectorAll('[data-ak-key]').forEach(input => {
        const key = input.dataset.akKey;
        if (input.hasAttribute('data-ak-secret') && q('[data-ak-clear="'+sel(key)+'"]')?.checked) { form.keys_clear[key] = '1'; return; }
        form.keys[key] = input.hasAttribute('data-ak-upper') ? input.value.trim().toUpperCase() : input.value;
      });
      host.querySelectorAll('[data-ak-meta-key]').forEach(row => {
        const id = row.dataset.akMetaKey;
        // A removed key sends only its removal, like the classic form's disabled fields.
        form.meta_profiles[id] = row.querySelector('[data-ak-meta-remove]').checked ? {remove:'1'}
          : Object.fromEntries([...row.querySelectorAll('[data-ak-meta]')].map(input => [input.dataset.akMeta, input.value]));
      });
      form.meta_primary = q('[name="ak-meta-primary"]:checked')?.value || '';
      form.meta_ads_frequency = q('[data-ak-meta-frequency]')?.value || 'daily';
      // A disabled box is not sent: outside production saving turns the audiences off, as on the classic page.
      const audiences = q('[data-ak-audiences]');
      if (audiences && !audiences.disabled && audiences.checked) form.meta_audiences_enabled = '1';
      host.querySelectorAll('[data-ak-review]').forEach(input => { form[input.dataset.akReview] = input.value; });
      form.google_review_scope = q('[data-ak-scope]')?.value || 'site';
      form.google_review_keys = [...host.querySelectorAll('[data-ak-review-key]:checked')].map(input => input.value);
      return form;
    }

    const snapshot = () => JSON.stringify(collect('save'));
    const payzoneSnapshot = () => JSON.stringify([...host.querySelectorAll('[data-ak-key^="PAYZONE_API_"], [data-ak-clear^="PAYZONE_API_"]')].map(input => input.type === 'checkbox' ? input.checked : input.value));

    function status(text, tone = '') {
      const line = q('[data-ak-status]');
      if (line) { line.textContent = text; line.dataset.tone = tone; }
    }

    function dirty() {
      if (!data?.canEdit || saving) return;
      const changed = snapshot() !== saved;
      status(changed ? 'Modifications non enregistrées.' : '', changed ? 'warn' : '');
    }

    function render() {
      if (!data) {
        host.innerHTML = failure
          ? '<div class="empty-state ak-error">'+icon('triangle-exclamation')+'<strong>Clés API indisponibles</strong><p>'+esc(failure)+'</p><button type="button" class="button" data-ak-retry>Réessayer</button></div>'
          : '<div class="ak-loading" role="status" aria-busy="true">Chargement des intégrations…</div>';
        return;
      }
      const list = tabs(), level = q('[data-ak-scope]')?.value;
      if (!list.some(([key]) => key === tab)) tab = list.some(([key]) => key === options.tab) ? options.tab : list[0][0];
      host.innerHTML = '<div class="ak-page"><header class="ak-head"><p class="ak-eyebrow">'+icon('plug-circle-bolt')+'Services connectés</p><h1>Clés API &amp; intégrations</h1>'
        +'<p>Centralisez ici les services tiers par fournisseur : Google, Meta, TikTok, Firebase et Payzone. Configurez les remboursements dans Payzone. Les clés du checkout restent gérées sur le serveur.</p>'
        +'<p>Toute valeur enregistrée ici est <strong>prioritaire</strong> sur <code>config/secrets.php</code>. Effacez une valeur CRM pour revenir automatiquement à la valeur de secours du serveur. Les secrets restent masqués et les clés du checkout restent en lecture seule.</p>'
        +(data.canEdit ? '' : '<p class="ak-readonly-note" role="note">'+icon('lock')+'Lecture seule : seuls les administrateurs enregistrent les intégrations.</p>')+'</header>'
        +'<div class="ak-tabs" role="tablist" aria-label="Fournisseurs">'+list.map(([key, label, name]) => '<button type="button" role="tab" id="ak-tab-'+key+'" aria-controls="ak-panel-'+key+'" aria-selected="'+(key === tab)+'" tabindex="'+(key === tab ? '0' : '-1')+'" data-ak-tab="'+key+'"><i class="'+esc(classes(name))+'" aria-hidden="true"></i>'+esc(label)+'</button>').join('')+'</div>'
        +'<form class="ak-form" data-ak-form novalidate>'
        +(data.providers || []).map(provider => '<section class="ak-panel" role="tabpanel" id="ak-panel-'+slug(provider.name)+'" aria-labelledby="ak-tab-'+slug(provider.name)+'"'+(slug(provider.name) === tab ? '' : ' hidden')+'>'+providerPanel(provider)+'</section>').join('')
        +'<section class="ak-panel" role="tabpanel" id="ak-panel-'+REVIEWS+'" aria-labelledby="ak-tab-'+REVIEWS+'"'+(tab === REVIEWS ? '' : ' hidden')+'>'+reviewsPanel()+'</section>'
        +(data.canEdit ? '<div class="ak-savebar"><p class="ak-status" role="status" data-ak-status></p><div class="ak-actions">'
          +'<button type="button" class="button" data-ak-save="test"'+(tab === REVIEWS ? '' : ' hidden')+'>'+icon('google', 'brands')+'<span>Enregistrer et tester les avis Google</span></button>'
          +'<button type="submit" class="button primary" data-ak-save="save">'+icon('floppy-disk')+'<span>Enregistrer les intégrations</span></button></div></div>' : '')
        +'</form></div>';
      // A save redraws the page: the level being configured stays selected.
      const scope = q('[data-ak-scope]');
      if (scope && level && [...scope.options].some(option => option.value === level)) scope.value = level;
      loadScope();
      saved = snapshot(); payzoneSaved = payzoneSnapshot();
      keepTabInView();
    }

    function keepTabInView() {
      const current = q('[data-ak-tab][aria-selected="true"]'), bar = q('.ak-tabs');
      if (current && bar && bar.scrollWidth > bar.clientWidth) bar.scrollLeft = Math.max(0, current.offsetLeft - (bar.clientWidth - current.offsetWidth) / 2);
    }

    // Tabs only show or hide their panel: every field stays in the one form, so typed values survive a tab change.
    function show(next, focus = false) {
      if (!tabs().some(([key]) => key === next)) return;
      tab = next;
      host.querySelectorAll('[data-ak-tab]').forEach(button => { const open = button.dataset.akTab === tab; button.setAttribute('aria-selected', String(open)); button.tabIndex = open ? 0 : -1; });
      host.querySelectorAll('.ak-panel').forEach(panel => { panel.hidden = panel.id !== 'ak-panel-'+tab; });
      const test = q('[data-ak-save="test"]');
      if (test) test.hidden = tab !== REVIEWS;
      const url = new URL(location.href); url.searchParams.set('tab', tab); history.replaceState(history.state, '', url);
      keepTabInView();
      if (focus) q('[data-ak-tab="'+tab+'"]')?.focus();
    }

    async function load() {
      reading?.abort(); reading = new AbortController();
      const signal = reading.signal;
      failure = ''; if (!data) render();
      try {
        data = await read('read', {}, signal);
        if (dead || signal.aborted) return;
      } catch (error) {
        if (error.name === 'AbortError' || dead) return;
        data = null; failure = error.message;
      }
      render();
    }

    function clearErrors() {
      host.querySelectorAll('.ak-field-error').forEach(line => { line.hidden = true; line.textContent = ''; });
      host.querySelectorAll('[aria-invalid="true"]').forEach(input => { input.removeAttribute('aria-invalid'); input.removeAttribute('aria-describedby'); });
    }

    function fieldError(input, message) {
      const box = input.closest('.ak-field, .ak-meta-key'), line = box?.querySelector('.ak-field-error');
      if (line) { line.textContent = message; line.hidden = false; if (!line.id) line.id = 'ak-error-'+Math.random().toString(36).slice(2); input.setAttribute('aria-describedby', line.id); }
      input.setAttribute('aria-invalid', 'true');
      const panel = input.closest('.ak-panel');
      if (panel) show(panel.id.replace('ak-panel-', ''));
      input.focus();
      status(message, 'danger');
    }

    /** The classic browser checks (patterns, Meta keys) before sending; the server checks again. */
    function invalid() {
      for (const input of host.querySelectorAll('[data-ak-pattern]')) {
        const value = input.value.trim();
        let pattern;
        try { pattern = new RegExp('^(?:'+input.dataset.akPattern+')$'); } catch { continue; }
        if (value && !pattern.test(value)) return [input, input.dataset.akTitle];
      }
      const kept = [...host.querySelectorAll('[data-ak-meta-key]')].filter(row => !row.querySelector('[data-ak-meta-remove]').checked);
      for (const row of kept) {
        const field = name => row.querySelector('[data-ak-meta="'+name+'"]'), isNew = row.hasAttribute('data-ak-new');
        const label = field('label').value.trim(), account = field('account_id').value.trim(), token = field('token').value.trim();
        if (isNew && !label && !account && !token) continue;
        if (!label) return [field('label'), 'Donnez un nom à cette clé Meta.'];
        if (!ACCOUNT.test(account)) return [field('account_id'), 'Compte publicitaire invalide : act_ suivi de chiffres, ou les chiffres seuls.'];
        if (isNew && !token) return [field('token'), 'Saisissez le jeton Marketing API de cette nouvelle clé.'];
      }
      const filled = kept.filter(row => !row.hasAttribute('data-ak-new') || [...row.querySelectorAll('[data-ak-meta]')].some(input => input.value.trim()));
      if (filled.length && !filled.some(row => row.querySelector('[name="ak-meta-primary"]').checked)) return [filled[0].querySelector('[name="ak-meta-primary"]'), 'Sélectionnez une seule clé principale parmi les clés conservées.'];
      return null;
    }

    function setBusy(mode) {
      host.querySelectorAll('[data-ak-save]').forEach(button => { button.disabled = !!mode; button.toggleAttribute('aria-busy', button.dataset.akSave === mode); });
    }

    async function save(mode) {
      if (saving || testing || !data?.canEdit) return;
      clearErrors();
      const problem = invalid();
      if (problem) { fieldError(...problem); return; }
      saving = mode; setBusy(mode); status(mode === 'test' ? 'Enregistrement et test des avis Google…' : 'Enregistrement…');
      try {
        const result = await read('save', {payload:JSON.stringify(collect(mode))}, undefined, {write:true});
        if (dead) return;
        data = result.state; saving = ''; render();
        const lines = ['Intégrations enregistrées. Les valeurs CRM sont maintenant prioritaires.'];
        let tone = 'success';
        if (result.tested !== null && result.tested !== undefined) {
          if (result.tested > 0) lines.push('Connexion réussie : '+plural(result.tested, 'avis récupéré', 'avis récupérés')+' depuis Google.');
          else { lines.push('Aucun avis récupéré. Vérifiez la clé (API Places activée), le Place ID, et les restrictions de la clé.'); tone = 'warn'; }
        }
        status(lines.join(' '), tone); notice(lines.join(' '));
        q('[data-ak-save="'+mode+'"]')?.focus();
      } catch (error) {
        if (dead) return;
        saving = ''; setBusy('');
        const field = error.data?.field;
        const input = field === 'meta' ? q('[data-ak-meta-list] input:not(:disabled)') : field ? q('[data-ak-key="'+sel(field)+'"]') : null;
        if (input) fieldError(input, error.message);
        else { status(error.message, 'danger'); q('[data-ak-save="'+mode+'"]')?.focus(); }
        notice(error.message);
      }
    }

    async function testPayzone(button) {
      if (testing || saving) return;
      const line = q('[data-ak-payzone-status]'), say = (text, tone) => { line.textContent = text; line.dataset.tone = tone; };
      if (payzoneSnapshot() !== payzoneSaved) { say('Enregistrez les modifications Payzone, puis relancez le test de connexion.', 'warn'); return; }
      testing = true; button.disabled = true; button.setAttribute('aria-busy', 'true'); button.querySelector('span').textContent = 'Test en cours…'; say('', '');
      try {
        const result = await transport().read('triplan_test_payzone_connection', {}, undefined, 'POST', {nonce:data.payzone?.nonce, timeout:15000, object:true,
          messages:{...messages, failed:'Test indisponible. Actualisez la page puis réessayez.'}});
        if (dead) return;
        say(String(result.message || ''), result.connected ? 'success' : 'danger');
      } catch (error) {
        if (dead) return;
        say(error.confirmed ? error.message : 'Connexion non confirmée. Réessayez le test ; aucune opération financière n’a été envoyée.', 'danger');
      } finally {
        if (!dead) { testing = false; button.disabled = false; button.removeAttribute('aria-busy'); button.querySelector('span').textContent = 'Tester la connexion'; }
      }
    }

    function addMetaKey() {
      const list = q('[data-ak-meta-list]');
      list.insertAdjacentHTML('beforeend', metaKey({id:randomId(), label:'', account_id:'', primary:false, configured:false, isNew:true}));
      const row = list.lastElementChild;
      if (!q('[name="ak-meta-primary"]:checked')) row.querySelector('[name="ak-meta-primary"]').checked = true;
      row.querySelector('[data-ak-meta="label"]').focus();
      dirty();
    }

    on('click', event => {
      const control = event.target.closest('button');
      if (!control || !host.contains(control)) return;
      if (control.matches('[data-ak-retry]')) { void load(); return; }
      if (control.matches('[data-ak-tab]')) { show(control.dataset.akTab); return; }
      if (control.matches('[data-ak-goto]')) { show(control.dataset.akGoto, true); return; }
      if (control.matches('[data-ak-save="test"]')) { void save('test'); return; }
      if (control.matches('[data-ak-meta-add]')) { addMetaKey(); return; }
      if (control.matches('[data-ak-payzone]')) void testPayzone(control);
    });
    on('keydown', event => {
      const current = event.target.closest?.('[data-ak-tab]');
      if (!current || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      const keys = tabs().map(([key]) => key), index = keys.indexOf(current.dataset.akTab);
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? keys.length - 1 : (index + (event.key === 'ArrowRight' ? 1 : -1) + keys.length) % keys.length;
      show(keys[next], true);
    });
    on('submit', event => {
      if (!event.target.matches('[data-ak-form]')) return;
      event.preventDefault(); void save('save');
    });
    on('change', event => {
      const target = event.target;
      if (target.matches('[data-ak-scope]')) loadScope();
      else if (target.matches('[data-ak-review-key]')) describePending();
      else if (target.matches('[data-ak-clear]')) { const input = q('[data-ak-key="'+sel(target.dataset.akClear)+'"]'); if (input) { input.disabled = target.checked; if (target.checked) input.value = ''; } }
      else if (target.matches('[data-ak-meta-remove]')) {
        const row = target.closest('[data-ak-meta-key]');
        row.classList.toggle('is-removed', target.checked);
        row.querySelectorAll('input:not([data-ak-meta-remove])').forEach(input => { input.disabled = target.checked; });
        if (target.checked) row.querySelector('[name="ak-meta-primary"]').checked = false;
      }
      dirty();
    });
    on('input', event => {
      if (event.target.matches('[aria-invalid="true"]')) { event.target.removeAttribute('aria-invalid'); const line = event.target.closest('.ak-field, .ak-meta-key')?.querySelector('.ak-field-error'); if (line) line.hidden = true; }
      dirty();
    });

    const ready = load();
    return {ready, busy:() => !!saving || testing, dirty:() => !!data?.canEdit && !!saved && snapshot() !== saved, destroy() { dead = true; events.abort(); reading?.abort(); }};
  }

  window.TriplanNextApiKeys = {mount};
})();
