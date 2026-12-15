/* « Référencement (SEO) » (#665 parts 3 and 4): the classic /CRM/seo page and its five tabs. The overview shows the
   classic cards (static pages and objects without a meta description, the sitemap, the backlinks), the Search Console
   snapshots (added through the classic triplan_seo_kpi_save; a date already entered is replaced) as one chart per
   measure with their table, and the completion per object type, which opens that type's list. « Pages et produits »
   lists the static pages and, per type, 20 published objects by title with a search; each opens its SEO (title, meta
   description, share image from the media library, canonical URL, noindex), saved through the classic
   triplan_seo_save_meta. « Sitemap » sets the regeneration frequency and the types included, and regenerates;
   « Backlinks » follows the links to the site (add, edit, remove); « IA / LLM » edits llms.txt's introduction, the AI
   robots allowed in robots.txt, and shows the last 30 days of AI robots and AI referrals. Reads go through
   triplan_next_seo (read, objects); saves through the classic actions, so only administrators save, as on the classic
   page. ?tab= opens a tab and follows it. */
(() => {
  'use strict';
  const ACTION = 'triplan_next_seo';
  const TABS = [['overview', 'Vue d’ensemble', 'gauge-high'], ['pages', 'Pages et produits', 'file-lines'], ['sitemap', 'Sitemap', 'sitemap'],
    ['backlinks', 'Backlinks', 'link'], ['ia', 'IA / LLM', 'robot']];
  const CATEGORIES = [['answer', 'Moteurs de réponse'], ['training', 'Entraînement et index']];
  const BACKLINK_STATES = {live:['is-ok', 'circle-check'], pending:['is-warn', 'clock'], lost:['is-danger', 'circle-xmark']};
  const LIMITS = {title:70, description:200};
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
  const icon = (name, family = 'solid') => '<i class="fa-'+family+' fa-'+name+'" aria-hidden="true"></i>';
  const safe = value => { if (!value) return ''; try { const url = new URL(value, location.href); return /^https?:$/.test(url.protocol) ? url.href : ''; } catch { return ''; } };
  const numbers = new Intl.NumberFormat('fr-FR'), decimals = digits => new Intl.NumberFormat('fr-FR', {minimumFractionDigits:digits, maximumFractionDigits:digits});
  const day = value => { const [y, m, d] = String(value).split('-'); return d ? d+'/'+m+'/'+y : String(value); };
  // The classic sitemap and llms.txt answers carry MySQL dates; the page prints them as the server's read does.
  const stamp = value => { const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/.exec(String(value || '')); return m ? m[3]+'/'+m[2]+'/'+m[1]+' '+m[4]+':'+m[5] : ''; };
  // A typed address must be complete: safe() would accept a relative one against the page.
  const absolute = value => /^https?:\/\/[^\s<>"]+$/i.test(String(value || '').trim());
  const bare = url => String(url || '').replace(/^https?:\/\//, '').replace(/\/$/, '');
  const plural = (count, one, many) => numbers.format(count)+' '+(count > 1 ? many : one);
  // Row keys are page:slug or object:id; quotes and backslashes are escaped for selectors all the same.
  const sel = value => String(value).replace(/["\\]/g, '\\$&');

  async function call(action, fields = {}, signal) {
    const config = window.TriplanNextConfig || {}, url = new URL(config.ajaxUrl || '', location.href);
    if (!config.ajaxUrl || !config.nonce || url.origin !== location.origin) throw Error('Session indisponible. Reconnectez-vous.');
    const body = new URLSearchParams({action, nonce:config.nonce});
    Object.entries(fields).forEach(([key, value]) => body.append(key, String(value)));
    let response, result;
    try {
      response = await fetch(url.href, {method:'POST', credentials:'same-origin', cache:'no-store', signal, body});
      result = await response.json();
    } catch (error) {
      if (error.name === 'AbortError') throw error;
      throw Error('Référencement indisponible. Réessayez.');
    }
    if (!response.ok || result?.success !== true || !result.data || typeof result.data !== 'object') throw Error(result?.data?.message || 'Action impossible. Réessayez.');
    return result.data;
  }

  function mount(host, options = {}) {
    const read = options.request || ((operation, fields, signal) => call(ACTION, {operation, ...fields}, signal));
    const send = options.save || ((action, fields, signal) => call(action, fields, signal));
    const notice = options.notice || (() => {}), modal = options.modal, confirm = options.confirm || (spec => window.CrmConfirm?.open(spec) ?? Promise.resolve(false));
    const charts = () => options.charts || window.PrototypeDashboardCharts, media = () => options.media || window.CrmMediaLibrary;
    const events = new AbortController(), on = (type, handler, capture = false) => host.addEventListener(type, handler, {signal:events.signal, capture});
    let data = null, failure = '', tab = TABS.some(([key]) => key === options.tab) ? options.tab : 'overview', reading = null, dead = false;
    const list = {type:'', paged:1, search:'', result:null, loading:false, error:'', controller:null, timer:0};
    let kpiBusy = false, editing = null, saving = '';
    const q = selector => host.querySelector(selector);
    // CRM Next replaces a select with its own dropdown just after it is drawn: focus whichever is shown.
    const focusChoice = select => setTimeout(() => {
      if (!select?.isConnected) return;
      ((select.classList.contains('choice-native-hidden') && select.parentElement.querySelector('.choice-control .dropdown-toggle')) || select).focus();
    }, 0);

    const state = (ok, okText, warnText) => ok
      ? '<span class="seo-state is-ok">'+icon('circle-check')+esc(okText)+'</span>'
      : '<span class="seo-state is-warn">'+icon('circle-exclamation')+esc(warnText)+'</span>';
    const card = (label, value, hint, name) => '<div class="seo-card"><span class="seo-card-label">'+icon(name)+esc(label)+'</span><strong>'+esc(value)+'</strong><span class="seo-card-hint">'+esc(hint)+'</span></div>';
    const editButton = (key, label) => '<button type="button" class="button compact" data-seo-edit="'+esc(key)+'" aria-label="'+esc((data.canEdit ? 'Éditer le SEO de ' : 'Voir le SEO de ')+label)+'">'+icon(data.canEdit ? 'pen' : 'eye')+(data.canEdit ? 'Éditer' : 'Voir')+'</button>';
    const row = (key, label, url, seo) => '<tr><th scope="row"><strong>'+esc(label)+'</strong>'+(safe(url) ? '<a class="seo-url" href="'+esc(safe(url))+'" target="_blank" rel="noopener">'+esc(url)+'</a>' : '')+'</th>'
      +'<td data-label="Titre SEO">'+state(!!seo.title, 'Renseigné', 'À compléter')+'</td><td data-label="Méta-description">'+state(!!seo.description, 'Renseignée', 'À compléter')+'</td>'
      +'<td data-label="Index">'+state(!seo.noindex, 'Indexée', 'noindex')+'</td><td class="seo-action">'+editButton(key, label)+'</td></tr>';
    const table = (first, body) => '<div class="seo-table-wrap"><table class="seo-table"><thead><tr><th scope="col">'+esc(first)+'</th><th scope="col">Titre SEO</th><th scope="col">Méta-description</th><th scope="col">Index</th><th scope="col"><span class="sr-only">Action</span></th></tr></thead><tbody>'+body+'</tbody></table></div>';

    function readings() {
      const kpis = data.kpis || [];
      if (!kpis.length) return '<p class="seo-empty-note">Aucun relevé pour l’instant. Ajoutez le premier pour voir l’évolution.</p>';
      const plot = (key, title) => '<figure class="seo-chart"><figcaption>'+esc(title)+'</figcaption><div class="dashboard-chart seo-chart-plot" data-seo-chart="'+key+'"><canvas role="img" aria-label="'+esc(title+' : '+plural(kpis.length, 'relevé', 'relevés')+', détail dans le tableau des relevés')+'"></canvas></div></figure>';
      return (charts() ? '<div class="seo-charts">'+plot('clicks', 'Clics par relevé')+plot('impressions', 'Impressions par relevé')+'</div>' : '')
        +'<details class="seo-readings"'+(charts() ? '' : ' open')+'><summary>Voir les relevés ('+numbers.format(kpis.length)+')</summary><div class="seo-table-wrap"><table class="seo-table seo-readings-table"><thead><tr><th scope="col">Date</th><th scope="col">Clics</th><th scope="col">Impressions</th><th scope="col">CTR</th><th scope="col">Position moy.</th></tr></thead><tbody>'
        +kpis.slice().reverse().map(kpi => '<tr><th scope="row">'+esc(day(kpi.snapshot_date))+'</th><td data-label="Clics">'+numbers.format(kpi.clicks)+'</td><td data-label="Impressions">'+numbers.format(kpi.impressions)+'</td><td data-label="CTR">'+decimals(2).format(kpi.ctr)+' %</td><td data-label="Position moy.">'+decimals(1).format(kpi.avg_position)+'</td></tr>').join('')
        +'</tbody></table></div></details>';
    }

    function drawCharts() {
      const C = charts(), kpis = data?.kpis || [];
      if (!C || !kpis.length) return;
      const labels = kpis.map(kpi => day(kpi.snapshot_date).replace(/\/(\d{2})(\d{2})$/, '/$2'));
      [['clicks', 'Clics'], ['impressions', 'Impressions']].forEach(([key, label]) => {
        const plot = q('[data-seo-chart="'+key+'"]');
        if (plot) C.render(plot, {type:'line', labels, datasets:[{label, data:kpis.map(kpi => kpi[key])}], format:'number'});
      });
    }

    const done = type => numbers.format(type.total - type.missing)+'/'+numbers.format(type.total)+' complétés';
    function overview() {
      const pages = data.pages || [], types = data.types || [];
      const pagesMissing = pages.filter(page => !page.seo?.description).length;
      const objects = types.reduce((sum, type) => sum + type.total, 0), objectsMissing = types.reduce((sum, type) => sum + type.missing, 0);
      const sitemap = data.sitemap || {}, backlinks = data.backlinks || {};
      const field = (name, label, type, extra = '') => '<label class="field"><span>'+esc(label)+'</span><input type="'+type+'" name="'+name+'" '+extra+'></label>';
      return '<div class="seo-cards">'
        +card('Pages statiques', numbers.format(pages.length), plural(pagesMissing, 'sans méta-description', 'sans méta-description'), 'file-lines')
        +card('Fiches produits / objets', numbers.format(objects), plural(objectsMissing, 'sans méta-description', 'sans méta-description'), 'layer-group')
        +card('Sitemap', numbers.format(sitemap.total || 0)+' URL', sitemap.generatedAt ? 'Généré le '+sitemap.generatedAt : 'Pas encore généré', 'sitemap')
        +card('Backlinks suivis', numbers.format(backlinks.total || 0), numbers.format(backlinks.live || 0)+' actifs · '+numbers.format(backlinks.pending || 0)+' en cours', 'link')
        +'</div><div class="seo-grid">'
        +'<section class="card seo-block" aria-labelledby="seo-kpis-title"><h2 id="seo-kpis-title">Suivi Google Search Console</h2>'
        +'<p class="seo-hint">Saisissez vos relevés (Performances → Total) pour suivre l’évolution. Une date déjà saisie est remplacée.</p>'
        +(data.canEdit ? '<form class="seo-kpi-form" data-seo-kpi-form novalidate>'
          +field('snapshot_date', 'Date', 'date', 'required value="'+esc(data.today)+'"')+field('clicks', 'Clics', 'number', 'min="0" step="1" value="0" inputmode="numeric"')
          +field('impressions', 'Impressions', 'number', 'min="0" step="1" value="0" inputmode="numeric"')+field('ctr', 'CTR %', 'number', 'min="0" step="0.01" value="0" inputmode="decimal"')
          +field('avg_position', 'Position moy.', 'number', 'min="0" step="0.1" value="0" inputmode="decimal"')
          +'<button class="button primary" data-seo-kpi-submit>'+icon('plus')+'Ajouter le relevé</button></form><p class="seo-status" role="status" data-seo-kpi-status></p>' : '')
        +'<div data-seo-readings>'+readings()+'</div>'
        +'<p class="seo-links"><a href="'+esc(safe(data.links?.searchConsole))+'" target="_blank" rel="noopener">Ouvrir Search Console'+icon('arrow-up-right-from-square')+'</a>'
        +'<a href="'+esc(safe(data.links?.sitemap))+'" target="_blank" rel="noopener">Voir le sitemap'+icon('arrow-up-right-from-square')+'</a></p></section>'
        +'<section class="card seo-block" aria-labelledby="seo-health-title"><h2 id="seo-health-title">Santé SEO par type</h2><p class="seo-hint">Méta-descriptions renseignées. Choisissez un type pour compléter les manquantes.</p>'
        +'<ul class="seo-health">'+types.map(type => '<li><button type="button" data-seo-type-jump="'+esc(type.key)+'"><span>'+icon(type.icon.replace(/^fa-solid fa-/, ''))+esc(type.label)+'</span>'
          +(type.total ? state(type.missing === 0, done(type), done(type)) : '<span class="seo-state is-none">'+icon('circle-minus')+'Aucun élément publié</span>')+icon('chevron-right')+'</button></li>').join('')+'</ul></section>'
        +'</div>';
    }

    function objectRows() {
      if (list.loading) return '<tr><td colspan="5" class="seo-table-note" role="status">Chargement…</td></tr>';
      if (list.error) return '<tr><td colspan="5" class="seo-table-note"><span role="alert">'+esc(list.error)+'</span> <button type="button" class="button compact" data-seo-objects-retry>Réessayer</button></td></tr>';
      const items = list.result?.items || [];
      if (!items.length) return '<tr><td colspan="5" class="seo-table-note">'+(list.search ? 'Aucun résultat pour « '+esc(list.search)+' ».' : 'Aucun élément publié.')+'</td></tr>';
      return items.map(item => row('object:'+item.id, item.title, item.url, item.seo || {})).join('');
    }

    function pager() {
      const result = list.result;
      if (list.loading || list.error || !result || !result.total) return '';
      const pages = Math.max(1, result.total_pages || 1);
      return '<nav class="seo-pager" aria-label="Pages de la liste"><button type="button" class="button compact" data-seo-page="prev"'+(result.paged <= 1 ? ' disabled' : '')+'>'+icon('chevron-left')+'Précédent</button>'
        +'<span>Page '+numbers.format(result.paged)+' sur '+numbers.format(pages)+' · '+plural(result.total, 'élément', 'éléments')+'</span>'
        +'<button type="button" class="button compact" data-seo-page="next"'+(result.paged >= pages ? ' disabled' : '')+'>Suivant'+icon('chevron-right')+'</button></nav>';
    }

    function pagesPanel() {
      const types = data.types || [];
      return '<section class="card seo-block" aria-labelledby="seo-static-title"><h2 id="seo-static-title">Pages statiques</h2>'
        +table('Page', (data.pages || []).map(page => row('page:'+page.key, page.label, page.url, page.seo || {})).join(''))+'</section>'
        +'<section class="card seo-block" aria-labelledby="seo-objects-title"><div class="seo-block-head"><h2 id="seo-objects-title">Objets et produits</h2><div class="seo-objects-tools">'
        +'<label class="field"><span class="sr-only">Type</span><select data-seo-objects-type>'+types.map(type => '<option value="'+esc(type.key)+'"'+(type.key === list.type ? ' selected' : '')+'>'+esc(type.label)+' ('+numbers.format(type.total)+')</option>').join('')+'</select></label>'
        +'<label class="field seo-search"><span class="sr-only">Rechercher</span>'+icon('magnifying-glass')+'<input type="search" data-seo-objects-search placeholder="Rechercher…" value="'+esc(list.search)+'"></label></div></div>'
        +'<div data-seo-objects>'+table('Titre', objectRows())+pager()+'</div></section>';
    }

    const ro = () => data.canEdit ? '' : ' disabled';
    const sitemapStatus = () => data.sitemap?.generatedAt ? 'Dernière génération : '+data.sitemap.generatedAt+' · '+numbers.format(data.sitemap.total || 0)+' URL' : 'Sitemap non encore généré.';
    function sitemapPanel() {
      const sitemap = data.sitemap || {}, counts = sitemap.counts || {};
      return '<section class="card seo-block" aria-labelledby="seo-sitemap-title"><h2 id="seo-sitemap-title">Sitemap XML</h2>'
        +'<p class="seo-hint">Publié sur <a href="'+esc(safe(data.links?.sitemap))+'" target="_blank" rel="noopener">'+esc(bare(data.links?.sitemap))+'</a>. Soumettez cette adresse dans Google Search Console.</p>'
        +'<form class="seo-settings-form" data-seo-sitemap-form novalidate>'
        +'<label class="field seo-frequency"><span>Fréquence de régénération</span><select name="frequency"'+ro()+'>'+(sitemap.frequencies || []).map(item => '<option value="'+esc(item.key)+'"'+(item.key === sitemap.frequency ? ' selected' : '')+'>'+esc(item.label)+'</option>').join('')+'</select></label>'
        +'<fieldset class="seo-checks"><legend>Types inclus</legend>'+(sitemap.types || []).map(type => '<label class="seo-check"><input type="checkbox" name="types" value="'+esc(type.key)+'"'+(type.enabled ? ' checked' : '')+ro()+'><span>'+esc(type.label)
          +' <span class="seo-count-inline" data-seo-sitemap-count="'+esc(type.key)+'">('+numbers.format(counts[type.key] || 0)+')</span></span></label>').join('')+'</fieldset>'
        +(data.canEdit ? '<div class="seo-actions"><button class="button" data-seo-sitemap-save>'+icon('floppy-disk')+'<span>Enregistrer les paramètres</span></button>'
          +'<button type="button" class="button primary" data-seo-sitemap-regenerate>'+icon('arrows-rotate')+'<span>Régénérer maintenant</span></button></div>' : '')
        +'</form><p class="seo-status" role="status" data-seo-sitemap-status>'+esc(sitemapStatus())+'</p>'
        +'<p class="seo-hint">Enregistrer les paramètres régénère aussi le sitemap.</p></section>';
    }

    function backlinkRows() {
      const items = data.backlinks?.items || [];
      if (!items.length) return '<tr><td colspan="8" class="seo-table-note">Aucun backlink suivi pour l’instant.</td></tr>';
      return items.map(item => {
        const [tone, name] = BACKLINK_STATES[item.status] || ['is-none', 'circle-minus'], target = safe(item.target_url), source = safe(item.source_url), label = bare(item.source_url);
        return '<tr><th scope="row">'+(source ? '<a class="seo-url" href="'+esc(source)+'" target="_blank" rel="noopener">'+esc(label)+'</a>' : esc(label))+'</th>'
          +'<td data-label="Ancre">'+esc(item.anchor || '—')+'</td>'
          +'<td data-label="Cible">'+(target ? '<a class="seo-url" href="'+esc(target)+'" target="_blank" rel="noopener">'+esc(bare(item.target_url))+'</a>' : '—')+'</td>'
          +'<td data-label="Type">'+esc(item.type_label)+'</td>'
          +'<td data-label="Statut"><span class="seo-state '+tone+'">'+icon(name)+esc(item.status_label)+'</span></td>'
          +'<td data-label="DR" class="seo-number">'+(item.domain_rating == null ? '—' : numbers.format(item.domain_rating))+'</td>'
          +'<td data-label="Date">'+esc(day(item.discovered_at))+'</td>'
          +'<td class="seo-action"><div class="seo-row-actions"><button type="button" class="button compact" data-seo-backlink-edit="'+esc(item.id)+'" aria-label="'+esc((data.canEdit ? 'Éditer le backlink de ' : 'Voir le backlink de ')+label)+'">'+icon(data.canEdit ? 'pen' : 'eye')+(data.canEdit ? 'Éditer' : 'Voir')+'</button>'
          +(data.canEdit ? '<button type="button" class="icon-button seo-danger" data-seo-backlink-delete="'+esc(item.id)+'" aria-label="'+esc('Supprimer le backlink de '+label)+'">'+icon('trash-can', 'regular')+'</button>' : '')+'</div></td></tr>';
      }).join('');
    }
    function backlinkCards() {
      const summary = data.backlinks || {};
      return card('Total', numbers.format(summary.total || 0), 'backlinks suivis', 'link')+card('Actifs', numbers.format(summary.live || 0), 'en ligne', 'circle-check')
        +card('En cours', numbers.format(summary.pending || 0), 'demandés ou à vérifier', 'clock')+card('Perdus', numbers.format(summary.lost || 0), 'retirés', 'circle-xmark');
    }
    function backlinksPanel() {
      return '<div class="seo-cards" data-seo-backlink-cards>'+backlinkCards()+'</div>'
        +'<section class="card seo-block" aria-labelledby="seo-backlinks-title"><div class="seo-block-head"><h2 id="seo-backlinks-title">Suivi des backlinks</h2>'
        +(data.canEdit ? '<button type="button" class="button primary" data-seo-backlink-add>'+icon('plus')+'Ajouter un backlink</button>' : '')+'</div>'
        +'<div class="seo-table-wrap"><table class="seo-table seo-backlinks-table"><thead><tr><th scope="col">Source</th><th scope="col">Ancre</th><th scope="col">Cible</th><th scope="col">Type</th><th scope="col">Statut</th>'
        +'<th scope="col"><abbr title="Domain Rating">DR</abbr></th><th scope="col">Date</th><th scope="col"><span class="sr-only">Actions</span></th></tr></thead><tbody data-seo-backlinks>'+backlinkRows()+'</tbody></table></div></section>';
    }

    const llmsStatus = () => data.ai?.llms?.generatedAt ? 'Dernière génération : '+data.ai.llms.generatedAt+' · '+plural(data.ai.llms.bytes || 0, 'octet', 'octets') : 'Fichier non encore généré.';
    function agents(list, none) {
      return '<ul class="seo-agents">'+((list || []).length ? list.map(agent => '<li><span>'+esc(agent.label)+'</span><strong>'+numbers.format(agent.hits)+'</strong></li>').join('') : '<li class="is-empty">'+esc(none)+'</li>')+'</ul>';
    }
    function aiChart(key, title, total, none) {
      return '<figure class="seo-chart"><figcaption>'+esc(title)+'</figcaption>'
        +(total && charts() ? '<div class="dashboard-chart seo-chart-plot" data-seo-ai-chart="'+key+'"><canvas role="img" aria-label="'+esc(title+' sur 31 jours, détail dans le tableau par jour')+'"></canvas></div>' : '<p class="seo-empty-note">'+esc(none)+'</p>')+'</figure>';
    }
    function aiPanel() {
      const ai = data.ai || {}, stats = ai.stats || {}, totals = stats.totals || {}, daily = stats.daily || [];
      const robots = CATEGORIES.map(([category, legend]) => '<fieldset class="seo-checks"><legend>'+esc(legend)+'</legend>'+(ai.bots || []).filter(bot => bot.category === category)
        .map(bot => '<label class="seo-check"><input type="checkbox" name="allowed" value="'+esc(bot.key)+'"'+(bot.allowed ? ' checked' : '')+ro()+'><span>'+esc(bot.label)+'</span></label>').join('')+'</fieldset>').join('');
      return '<p class="seo-hint seo-panel-intro">Aidez les moteurs de réponse IA (ChatGPT, Perplexity, Gemini, Copilot, Claude) à citer Triplan. <a href="'+esc(safe(data.links?.aiGuide))+'">Guide Optimisation IA (GEO)</a></p>'
        +'<div class="seo-grid seo-grid-even">'
        +'<section class="card seo-block" aria-labelledby="seo-llms-title"><h2 id="seo-llms-title">Fichier llms.txt</h2>'
        +'<p class="seo-hint">Carte du site pour les IA, publiée sur <a href="'+esc(safe(data.links?.llms))+'" target="_blank" rel="noopener">'+esc(bare(data.links?.llms))+'</a>.</p>'
        +'<form class="seo-settings-form" data-seo-llms-form novalidate><label class="field"><span>Présentation de l’agence</span><textarea name="intro" rows="5"'+(data.canEdit ? '' : ' readonly')+'>'+esc(ai.intro)+'</textarea></label>'
        +'<div class="seo-actions">'+(data.canEdit ? '<button class="button primary" data-seo-llms-save>'+icon('arrows-rotate')+'<span>Enregistrer et régénérer</span></button>' : '')
        +'<a class="button" href="'+esc(safe(data.links?.llms))+'" target="_blank" rel="noopener">Voir le fichier'+icon('arrow-up-right-from-square')+'</a></div></form>'
        +'<p class="seo-status" role="status" data-seo-llms-status>'+esc(llmsStatus())+'</p></section>'
        +'<section class="card seo-block" aria-labelledby="seo-robots-title"><h2 id="seo-robots-title">Accès des robots IA</h2>'
        +'<p class="seo-hint">Un moteur doit pouvoir explorer le site pour le citer. Ces choix modifient robots.txt.</p>'
        +'<form class="seo-settings-form" data-seo-ai-policy-form novalidate>'+robots
        +'<div class="seo-actions">'+(data.canEdit ? '<button class="button primary" data-seo-ai-policy-save>'+icon('floppy-disk')+'<span>Enregistrer les accès</span></button>' : '')
        +'<a class="button" href="'+esc(safe(data.links?.robots))+'" target="_blank" rel="noopener">Voir robots.txt'+icon('arrow-up-right-from-square')+'</a></div></form>'
        +'<p class="seo-status" role="status" data-seo-ai-policy-status></p></section></div>'
        +'<section class="card seo-block" aria-labelledby="seo-ai-stats-title"><h2 id="seo-ai-stats-title">Suivi IA · 30 derniers jours</h2>'
        +'<div class="seo-cards">'+card('Passages de robots IA', numbers.format(totals.crawls || 0), 'pages lues par un robot', 'robot')+card('Visites depuis une IA', numbers.format(totals.referrals || 0), 'arrivées depuis un moteur IA', 'arrow-right-to-bracket')+'</div>'
        +'<div class="seo-charts"><div class="seo-ai-column">'+aiChart('crawls', 'Passages de robots IA par jour', totals.crawls, 'Aucun passage sur la période.')+agents(stats.crawlsByAgent, 'Aucun robot IA sur la période.')+'</div>'
        +'<div class="seo-ai-column">'+aiChart('referrals', 'Visites depuis une IA par jour', totals.referrals, 'Aucune visite sur la période.')+agents(stats.referralsByAgent, 'Aucune visite depuis une IA sur la période.')+'</div></div>'
        +'<details class="seo-readings"'+(charts() ? '' : ' open')+'><summary>Voir le détail par jour</summary><div class="seo-table-wrap"><table class="seo-table seo-readings-table seo-ai-daily"><thead><tr><th scope="col">Date</th><th scope="col">Passages de robots</th><th scope="col">Visites depuis une IA</th></tr></thead><tbody>'
        +daily.slice().reverse().map(row => '<tr><th scope="row">'+esc(day(row.date))+'</th><td>'+numbers.format(row.crawls)+'</td><td>'+numbers.format(row.referrals)+'</td></tr>').join('')+'</tbody></table></div></details>'
        +'<p class="seo-hint seo-footnote">Les passages de robots sont comptés par le serveur, sans garantie derrière le cache ; les visites viennent du suivi des visites.</p></section>';
    }

    function drawAiCharts() {
      const C = charts(), daily = data?.ai?.stats?.daily || [];
      if (!C || !daily.length) return;
      const labels = daily.map(row => day(row.date).slice(0, 5));
      [['crawls', 'Passages de robots IA'], ['referrals', 'Visites depuis une IA']].forEach(([key, label]) => {
        const plot = q('[data-seo-ai-chart="'+key+'"]');
        if (plot) C.render(plot, {type:'line', labels, datasets:[{label, data:daily.map(row => row[key])}], format:'number'});
      });
    }

    // Unsaved settings survive a tab change, as on the classic page where every tab stays in the page.
    const drafts = {}, DRAFTS = ['data-seo-sitemap-form', 'data-seo-llms-form', 'data-seo-ai-policy-form'];
    function keepDraft(form) {
      const key = DRAFTS.find(name => form.hasAttribute(name));
      if (key) drafts[key] = [...form.elements].filter(node => node.name).map(node => [node.name, node.value, node.type === 'checkbox' ? node.checked : null]);
    }
    function restoreDrafts() {
      Object.entries(drafts).forEach(([key, values]) => {
        const form = q('['+key+']');
        if (form) values.forEach(([name, value, checked]) => {
          const node = [...form.elements].find(item => item.name === name && (checked === null || item.value === value));
          if (node && checked === null) node.value = value; else if (node) node.checked = checked;
        });
      });
    }

    const PANELS = {overview:() => overview(), pages:() => pagesPanel(), sitemap:() => sitemapPanel(), backlinks:() => backlinksPanel(), ia:() => aiPanel()};
    function render() {
      charts()?.clear?.(host);
      if (!data) {
        host.innerHTML = failure
          ? '<div class="empty-state seo-error">'+icon('triangle-exclamation')+'<strong>Référencement indisponible</strong><p>'+esc(failure)+'</p><button type="button" class="button" data-seo-retry>Réessayer</button></div>'
          : '<div class="seo-loading" role="status" aria-busy="true">Chargement du référencement…</div>';
        return;
      }
      host.innerHTML = '<div class="seo-page"><header class="seo-head"><div><h1 id="seo-title">Référencement (SEO)</h1>'
        +'<p>Titres, méta-descriptions et partage des pages publiques, suivi Google Search Console. <a href="'+esc(safe(data.links?.guide))+'">Guide Google Search Console</a></p>'
        +(data.canEdit ? '' : '<p class="seo-readonly" role="note">'+icon('lock')+'Lecture seule : seuls les administrateurs enregistrent le référencement.</p>')+'</div></header>'
        +'<div class="seo-tabs" role="tablist" aria-label="Vues du référencement">'+TABS.map(([key, label, name]) => '<button type="button" role="tab" id="seo-tab-'+key+'" aria-controls="seo-panel-'+key+'" aria-selected="'+(key === tab)+'" tabindex="'+(key === tab ? '0' : '-1')+'" data-seo-tab="'+key+'">'+icon(name)+esc(label)+'</button>').join('')+'</div>'
        +TABS.map(([key]) => '<section class="seo-panel" role="tabpanel" id="seo-panel-'+key+'" aria-labelledby="seo-tab-'+key+'"'+(tab === key ? '' : ' hidden')+'>'+(tab === key ? PANELS[key]() : '')+'</section>').join('')+'</div>';
      restoreDrafts();
      if (tab === 'overview') drawCharts();
      if (tab === 'ia') drawAiCharts();
      // Five tabs scroll sideways on a phone: keep the open one in view.
      const current = q('[data-seo-tab][aria-selected="true"]'), bar = q('.seo-tabs');
      if (current && bar && bar.scrollWidth > bar.clientWidth) bar.scrollLeft = Math.max(0, current.offsetLeft - (bar.clientWidth - current.offsetWidth) / 2);
    }

    function refreshObjects() {
      const region = q('[data-seo-objects]');
      if (region) region.innerHTML = table('Titre', objectRows())+pager();
    }

    async function load(quiet = false) {
      reading?.abort(); reading = new AbortController();
      const signal = reading.signal;
      if (!quiet) { failure = ''; if (!data) render(); }
      try {
        data = await read('read', {}, signal);
        if (dead || signal.aborted) return;
        if (!list.type || !(data.types || []).some(type => type.key === list.type)) list.type = data.types?.[0]?.key || '';
      } catch (error) {
        if (error.name === 'AbortError' || dead) return;
        if (data && quiet) { notice(error.message); return; }
        data = null; failure = error.message;
      }
      render();
      if (tab === 'pages' && !list.result && !list.loading) void objects();
    }

    async function objects() {
      list.controller?.abort(); list.controller = new AbortController();
      const signal = list.controller.signal;
      list.loading = true; list.error = ''; refreshObjects();
      try {
        const result = await read('objects', {object_type:list.type, paged:list.paged, search:list.search}, signal);
        if (dead || signal.aborted) return;
        list.result = result; list.paged = result.paged || 1;
      } catch (error) {
        if (error.name === 'AbortError' || dead) return;
        list.result = null; list.error = error.message;
      }
      list.loading = false; refreshObjects();
    }

    function show(next, focus = false) {
      if (!TABS.some(([key]) => key === next)) return;
      tab = next;
      const url = new URL(location.href); url.searchParams.set('tab', tab); history.replaceState(history.state, '', url);
      render();
      if (focus) q('[data-seo-tab="'+tab+'"]')?.focus();
      if (tab === 'pages' && !list.result && !list.loading) void objects();
    }

    async function addKpi(form) {
      if (kpiBusy) return;
      const status = q('[data-seo-kpi-status]'), submit = form.querySelector('[data-seo-kpi-submit]'), date = form.elements.snapshot_date;
      // CRM Next draws its own date picker over the hidden date field: an empty date is said here, by the picker.
      if (!date.value) { status.textContent = 'Choisissez la date du relevé.'; status.dataset.tone = 'danger'; (date.parentElement.querySelector('.date-trigger') || date).focus(); return; }
      if (!form.reportValidity()) return;
      const fields = Object.fromEntries(['snapshot_date', 'clicks', 'impressions', 'ctr', 'avg_position'].map(name => [name, form.elements[name].value]));
      kpiBusy = true; submit.disabled = true; submit.setAttribute('aria-busy', 'true'); status.textContent = 'Enregistrement…'; status.dataset.tone = '';
      try {
        const result = await send('triplan_seo_kpi_save', fields, events.signal);
        if (dead) return;
        data.kpis = Array.isArray(result.snapshots) ? result.snapshots : data.kpis;
        charts()?.clear?.(q('[data-seo-readings]'));
        q('[data-seo-readings]').innerHTML = readings(); drawCharts();
        status.textContent = 'Relevé du '+day(fields.snapshot_date)+' enregistré.'; status.dataset.tone = 'success';
      } catch (error) {
        if (error.name === 'AbortError' || dead) return;
        status.textContent = error.message; status.dataset.tone = 'danger';
      } finally {
        kpiBusy = false; if (submit.isConnected) { submit.disabled = false; submit.removeAttribute('aria-busy'); }
      }
    }

    function target(key) {
      const [kind, id] = key.split(/:(.*)/s);
      if (kind === 'page') { const page = (data.pages || []).find(item => item.key === id); return page && {kind, key:id, label:page.label, url:page.url, seo:page.seo || {}}; }
      const item = (list.result?.items || []).find(entry => String(entry.id) === id);
      return item && {kind:'object', id:item.id, label:item.title, url:item.url, seo:item.seo || {}};
    }

    function edit(key, opener) {
      const item = target(key);
      if (!item || !modal) return;
      const canEdit = !!data.canEdit, seo = item.seo, ro = canEdit ? '' : ' readonly';
      const form = document.createElement('form');
      form.className = 'seo-meta-form'; form.noValidate = true;
      const counted = (name, label, value, area) => '<label class="field"><span>'+esc(label)+'</span>'
        +(area ? '<textarea name="'+name+'" rows="4" maxlength="'+LIMITS[name]+'"'+ro+'>'+esc(value)+'</textarea>' : '<input type="text" name="'+name+'" maxlength="'+LIMITS[name]+'" value="'+esc(value)+'"'+ro+'>')
        +'<small class="seo-count" data-seo-count="'+name+'" aria-live="polite">'+String(value || '').length+' / '+LIMITS[name]+'</small></label>';
      form.innerHTML = (safe(item.url) ? '<p class="seo-meta-url"><a href="'+esc(safe(item.url))+'" target="_blank" rel="noopener">'+esc(item.url)+icon('arrow-up-right-from-square')+'</a></p>' : '')
        +counted('title', 'Titre SEO', seo.title, false)+counted('description', 'Méta-description', seo.description, true)
        +'<div class="field seo-share" role="group" aria-labelledby="seo-share-label" aria-describedby="seo-share-help"><span id="seo-share-label">Image de partage</span><input type="hidden" name="og_image" value="'+esc(seo.og_image)+'">'
        +'<div class="seo-share-preview"><img alt="Aperçu de l’image de partage" data-seo-share-image hidden><p data-seo-share-empty>Aucune image personnalisée.</p></div>'
        +(canEdit ? '<div class="seo-share-actions"><button type="button" class="button soft" data-seo-share-pick aria-haspopup="dialog">'+icon('images', 'regular')+'<span data-seo-share-label>Choisir dans la médiathèque</span></button>'
          +'<button type="button" class="button soft seo-danger" data-seo-share-remove hidden>'+icon('xmark')+'Retirer</button></div>' : '')
        +'<small id="seo-share-help" class="field-hint">Sans image personnalisée, l’image par défaut de la page est utilisée.</small><p class="seo-status" role="status" data-seo-share-status></p></div>'
        +'<label class="field"><span>URL canonique (optionnel)</span><input type="url" name="canonical" placeholder="https://…" value="'+esc(seo.canonical)+'"'+ro+'></label>'
        +'<label class="seo-check"><input type="checkbox" name="noindex"'+(seo.noindex ? ' checked' : '')+(canEdit ? '' : ' disabled')+'><span>Exclure des moteurs (noindex)</span></label>'
        +'<p class="seo-meta-error" role="alert" hidden></p>'
        +'<div class="dialog-actions">'+(canEdit ? '<button type="button" class="button" data-seo-meta-cancel>Annuler</button><button class="button primary" data-seo-meta-save>'+icon('floppy-disk')+'Enregistrer</button>' : '<button type="button" class="button" data-seo-meta-cancel>Fermer</button>')+'</div>';
      editing = {item, busy:false};
      modal('SEO — '+item.label, form);
      const dialog = form.closest('dialog'), image = form.querySelector('[data-seo-share-image]'), empty = form.querySelector('[data-seo-share-empty]');
      const status = form.querySelector('[data-seo-share-status]'), error = form.querySelector('.seo-meta-error'), save = form.querySelector('[data-seo-meta-save]');
      const message = text => { status.textContent = text; };
      const preview = () => {
        const value = form.elements.og_image.value, url = safe(value);
        image.hidden = !url; empty.hidden = !!url;
        if (url) image.src = url; else image.removeAttribute('src');
        const remove = form.querySelector('[data-seo-share-remove]'), label = form.querySelector('[data-seo-share-label]');
        if (remove) remove.hidden = !value;
        if (label) label.textContent = value ? 'Modifier l’image' : 'Choisir dans la médiathèque';
        if (value && !url) message('L’aperçu est indisponible. Vous pouvez remplacer cette image.');
      };
      image.addEventListener('error', () => { image.hidden = true; message('L’aperçu est indisponible. Vous pouvez remplacer cette image.'); });
      preview();
      form.addEventListener('input', event => {
        const counter = form.querySelector('[data-seo-count="'+event.target.name+'"]');
        if (counter) counter.textContent = event.target.value.length+' / '+LIMITS[event.target.name];
        if (event.target.name === 'canonical') event.target.setCustomValidity('');
      });
      const lock = busy => {
        editing.busy = busy;
        form.querySelectorAll('input:not([type="hidden"]),textarea,button').forEach(node => { node.disabled = busy || (!canEdit && node.type === 'checkbox'); });
        if (save) { save.setAttribute('aria-busy', String(busy)); save.lastChild.textContent = busy ? 'Enregistrement…' : 'Enregistrer'; }
      };
      form.addEventListener('click', async event => {
        const control = event.target.closest('button');
        if (!control || control.disabled) return;
        if (control.matches('[data-seo-meta-cancel]')) { dialog?.close(); return; }
        if (control.matches('[data-seo-share-remove]')) {
          form.elements.og_image.value = ''; preview(); message('L’image par défaut sera utilisée après enregistrement.');
          form.querySelector('[data-seo-share-pick]')?.focus();
          return;
        }
        if (control.matches('[data-seo-share-pick]')) {
          const library = media();
          if (!library?.pick) { message('La médiathèque est indisponible. Rechargez la page, puis réessayez.'); return; }
          message('');
          const chosen = await library.pick({multiple:false, selectedIds:[], scope:'seo', recordId:0, anchor:control});
          if (dead || !form.isConnected || !chosen?.length) return;
          const url = safe(chosen[0].url);
          if (!url) { message('Choisissez une image valide dans la médiathèque.'); return; }
          form.elements.og_image.value = url; preview(); message('Image sélectionnée. Enregistrez pour l’appliquer.');
          control.focus();
        }
      });
      form.addEventListener('submit', async event => {
        event.preventDefault();
        if (!canEdit || editing?.busy) return;
        const canonical = form.elements.canonical, value = canonical.value.trim();
        canonical.setCustomValidity(value && !absolute(value) ? 'Saisissez une adresse HTTP(S) complète, ou laissez le champ vide.' : '');
        if (!form.reportValidity()) return;
        error.hidden = true; lock(true);
        const fields = {kind:item.kind, title:form.elements.title.value, description:form.elements.description.value, og_image:form.elements.og_image.value, canonical:value, noindex:form.elements.noindex.checked ? '1' : '0'};
        if (item.kind === 'page') fields.page_key = item.key; else fields.id = item.id;
        try {
          await send('triplan_seo_save_meta', fields, events.signal);
          if (dead) return;
          editing = null; dialog?.close(); notice('SEO enregistré.');
          // Both reloads finish before the row's button gets the focus back.
          await Promise.all([load(true), item.kind === 'object' ? objects() : null]);
          if (dead) return;
          (q('[data-seo-edit="'+sel(key)+'"]') || (opener?.isConnected ? opener : null))?.focus();
        } catch (failed) {
          if (failed.name === 'AbortError' || dead) return;
          lock(false); error.textContent = failed.message; error.hidden = false; save?.focus();
        }
      });
      dialog?.addEventListener('close', () => {
        if (editing?.item === item) editing = null;
        if (opener?.isConnected && !host.contains(document.activeElement)) opener.focus();
      }, {once:true});
      form.elements.title.focus();
    }

    // A save runs alone; its button says what runs and its status line says how it ended.
    function busy(button, on, text) {
      const label = button?.querySelector('span');
      if (!button) return;
      if (on) { button.dataset.idle = label?.textContent || ''; if (label) label.textContent = text; button.setAttribute('aria-busy', 'true'); }
      else { if (label && button.dataset.idle) label.textContent = button.dataset.idle; button.removeAttribute('aria-busy'); }
    }
    const say = (node, text, tone = '') => { if (node) { node.textContent = text; node.dataset.tone = tone; } };
    async function run(form, button, text, status, pending, work) {
      if (saving || !data.canEdit) return;
      const buttons = [...form.querySelectorAll('button')];
      saving = 'form';
      buttons.forEach(node => { node.disabled = true; }); busy(button, true, text); say(status, pending);
      try {
        const message = await work();
        if (dead) return;
        DRAFTS.forEach(name => { if (form.hasAttribute(name)) delete drafts[name]; });
        say(status, message, 'success');
      } catch (error) {
        if (error.name === 'AbortError' || dead) return;
        say(status, error.message, 'danger');
      } finally {
        saving = '';
        if (form.isConnected) {
          buttons.forEach(node => { node.disabled = false; }); busy(button, false);
          // A disabled button drops focus to the page: give it back.
          if (!host.contains(document.activeElement) && !document.querySelector('dialog[open]')) button?.focus();
        }
      }
    }

    function sitemapAction(form, regenerate) {
      const button = form.querySelector(regenerate ? '[data-seo-sitemap-regenerate]' : '[data-seo-sitemap-save]');
      const types = [...form.querySelectorAll('input[name="types"]:checked')].map(input => input.value);
      return run(form, button, regenerate ? 'Génération…' : 'Enregistrement…', q('[data-seo-sitemap-status]'), regenerate ? 'Génération du sitemap…' : 'Enregistrement des paramètres…', async () => {
        const result = regenerate ? await send('triplan_seo_sitemap_regenerate', {}, events.signal)
          : await send('triplan_seo_sitemap_settings', {frequency:form.elements.frequency.value, types:types.join(',')}, events.signal);
        const status = result.status || {}, sitemap = data.sitemap;
        Object.assign(sitemap, {total:Number(status.total) || 0, generatedAt:stamp(status.generated_at), frequency:status.frequency || sitemap.frequency, counts:status.counts || {}});
        if (!regenerate) (sitemap.types || []).forEach(type => { type.enabled = types.includes(type.key); });
        (sitemap.types || []).forEach(type => { const node = q('[data-seo-sitemap-count="'+sel(type.key)+'"]'); if (node) node.textContent = '('+numbers.format(sitemap.counts[type.key] || 0)+')'; });
        return (regenerate ? 'Sitemap régénéré. ' : 'Paramètres enregistrés. ')+sitemapStatus();
      });
    }

    function saveLlms(form) {
      const intro = form.elements.intro.value;
      return run(form, form.querySelector('[data-seo-llms-save]'), 'Génération…', q('[data-seo-llms-status]'), 'Génération de llms.txt…', async () => {
        const status = (await send('triplan_llms_regenerate', {intro}, events.signal)).status || {};
        // An empty introduction gives back the default one, as on the server.
        data.ai.intro = intro.trim() ? intro : (data.ai.defaultIntro || '');
        if (!intro.trim()) form.elements.intro.value = data.ai.intro;
        data.ai.llms = {generatedAt:stamp(status.generated_at), bytes:Number(status.bytes) || 0};
        return 'llms.txt régénéré. '+llmsStatus();
      });
    }

    function savePolicy(form) {
      const allowed = [...form.querySelectorAll('input[name="allowed"]:checked')].map(input => input.value);
      return run(form, form.querySelector('[data-seo-ai-policy-save]'), 'Enregistrement…', q('[data-seo-ai-policy-status]'), 'Enregistrement des accès…', async () => {
        const policy = (await send('triplan_ai_policy_save', {allowed:allowed.join(',')}, events.signal)).policy || {};
        (data.ai.bots || []).forEach(bot => { bot.allowed = !!policy[bot.key]; });
        const count = (data.ai.bots || []).filter(bot => bot.allowed).length;
        return 'Accès enregistrés : '+plural(count, 'robot autorisé', 'robots autorisés')+' sur '+numbers.format((data.ai.bots || []).length)+'.';
      });
    }

    function applyBacklinks(result) {
      const backlinks = data.backlinks, summary = result.summary || {};
      backlinks.items = Array.isArray(result.items) ? result.items : backlinks.items;
      ['total', 'live', 'pending', 'lost'].forEach(key => { backlinks[key] = Number(summary[key]) || 0; });
      const rows = q('[data-seo-backlinks]'), cards = q('[data-seo-backlink-cards]');
      if (rows) rows.innerHTML = backlinkRows();
      if (cards) cards.innerHTML = backlinkCards();
    }

    function editBacklink(item, opener) {
      if (!modal) return;
      const canEdit = !!data.canEdit, value = item || {}, readonly = canEdit ? '' : ' readonly', disabled = canEdit ? '' : ' disabled';
      const form = document.createElement('form');
      form.className = 'seo-meta-form seo-backlink-form'; form.noValidate = true;
      const field = (label, html) => '<label class="field"><span>'+esc(label)+'</span>'+html+'</label>';
      const choose = (name, list, current) => {
        const chosen = list.some(option => option.key === current) ? current : (name === 'type' ? 'other' : 'pending');
        return '<select name="'+name+'"'+disabled+'>'+list.map(option => '<option value="'+esc(option.key)+'"'+(option.key === chosen ? ' selected' : '')+'>'+esc(option.label)+'</option>').join('')+'</select>';
      };
      form.innerHTML = field('Page source *', '<input type="url" name="source_url" required maxlength="500" placeholder="https://…" value="'+esc(value.source_url)+'"'+readonly+'>')
        +field('Texte du lien (ancre)', '<input type="text" name="anchor" maxlength="255" value="'+esc(value.anchor)+'"'+readonly+'>')
        +field('Page cible sur le site', '<input type="url" name="target_url" maxlength="500" placeholder="https://…" value="'+esc(value.target_url)+'"'+readonly+'>')
        +'<div class="seo-form-row">'+field('Type', choose('type', data.backlinks.types || [], value.type))+field('Statut', choose('status', data.backlinks.statuses || [], value.status))+'</div>'
        +'<div class="seo-form-row">'+field('Domain Rating (0 à 100)', '<input type="number" name="domain_rating" min="0" max="100" step="1" inputmode="numeric" value="'+esc(value.domain_rating ?? '')+'"'+readonly+'>')
        +field('Date', '<input type="date" name="discovered_at" value="'+esc(value.discovered_at || data.today)+'"'+disabled+'>')+'</div>'
        +field('Notes', '<textarea name="notes" rows="3" maxlength="1000"'+readonly+'>'+esc(value.notes)+'</textarea>')
        +'<p class="seo-meta-error" role="alert" hidden></p>'
        +'<div class="dialog-actions">'+(canEdit ? '<button type="button" class="button" data-seo-dialog-cancel>Annuler</button><button class="button primary" data-seo-backlink-save>'+icon('floppy-disk')+'<span>Enregistrer</span></button>'
          : '<button type="button" class="button" data-seo-dialog-cancel>Fermer</button>')+'</div>';
      editing = {item:value, busy:false};
      modal(item ? (canEdit ? 'Modifier le backlink' : 'Backlink') : 'Ajouter un backlink', form);
      const dialog = form.closest('dialog'), error = form.querySelector('.seo-meta-error'), save = form.querySelector('[data-seo-backlink-save]');
      const lock = on => {
        editing.busy = on;
        form.querySelectorAll('input,select,textarea,button').forEach(node => { node.disabled = on; });
        busy(save, on, 'Enregistrement…');
      };
      form.addEventListener('input', event => { if (event.target.type === 'url') event.target.setCustomValidity(''); });
      form.addEventListener('click', event => { if (event.target.closest('[data-seo-dialog-cancel]') && !editing?.busy) dialog?.close(); });
      form.addEventListener('submit', async event => {
        event.preventDefault();
        if (!canEdit || editing?.busy) return;
        const source = form.elements.source_url, target = form.elements.target_url;
        source.setCustomValidity(!source.value.trim() ? 'Saisissez l’adresse de la page qui contient le lien.' : !absolute(source.value) ? 'Saisissez une adresse HTTP(S) complète.' : '');
        target.setCustomValidity(target.value.trim() && !absolute(target.value) ? 'Saisissez une adresse HTTP(S) complète, ou laissez le champ vide.' : '');
        if (!form.reportValidity()) return;
        const fields = {id:value.id || '', ...Object.fromEntries(['source_url', 'anchor', 'target_url', 'type', 'status', 'domain_rating', 'discovered_at', 'notes']
          .map(name => [name, name === 'notes' ? form.elements[name].value : form.elements[name].value.trim()]))};
        error.hidden = true; lock(true);
        try {
          applyBacklinks(await send('triplan_seo_backlink_save', fields, events.signal));
          if (dead) return;
          editing = null; dialog?.close(); notice('Backlink enregistré.');
          // An edit's row was redrawn: focus its new button. An add returns to « Ajouter », as the dialog does.
          if (value.id) q('[data-seo-backlink-edit="'+sel(value.id)+'"]')?.focus();
        } catch (failed) {
          if (failed.name === 'AbortError' || dead) return;
          lock(false); error.textContent = failed.message; error.hidden = false; save?.focus();
        }
      });
      dialog?.addEventListener('close', () => {
        if (editing?.item === value) editing = null;
        if (opener?.isConnected && !host.contains(document.activeElement)) opener.focus();
      }, {once:true});
      (canEdit ? form.elements.source_url : form.querySelector('[data-seo-dialog-cancel]')).focus();
    }

    async function removeBacklink(id, button) {
      const item = (data.backlinks?.items || []).find(entry => String(entry.id) === String(id));
      if (!item || saving || !data.canEdit) return;
      const accepted = await confirm({title:'Supprimer ce backlink ?', message:bare(item.source_url)+(item.anchor ? ' · '+item.anchor : ''), confirmLabel:'Supprimer', danger:true});
      if (!accepted || dead) return;
      const index = [...host.querySelectorAll('[data-seo-backlink-edit]')].findIndex(node => node.dataset.seoBacklinkEdit === String(id));
      saving = 'backlink'; button.disabled = true; button.setAttribute('aria-busy', 'true');
      try {
        applyBacklinks(await send('triplan_seo_backlink_delete', {id:item.id}, events.signal));
        if (dead) return;
        notice('Backlink supprimé.');
        const rows = [...host.querySelectorAll('[data-seo-backlink-edit]')];
        (rows[Math.min(index, rows.length - 1)] || q('[data-seo-backlink-add]'))?.focus();
      } catch (error) {
        if (error.name === 'AbortError' || dead) return;
        notice(error.message);
        if (button.isConnected) { button.disabled = false; button.removeAttribute('aria-busy'); }
      } finally {
        saving = '';
      }
    }

    on('click', event => {
      const control = event.target.closest('button');
      if (!control || control.disabled) return;
      if (control.matches('[data-seo-retry]')) { void load(); return; }
      if (control.matches('[data-seo-tab]')) { show(control.dataset.seoTab); return; }
      if (control.matches('[data-seo-type-jump]')) {
        list.type = control.dataset.seoTypeJump; list.paged = 1; list.search = ''; list.result = null;
        show('pages'); focusChoice(q('[data-seo-objects-type]')); return;
      }
      if (control.matches('[data-seo-objects-retry]')) { void objects(); return; }
      if (control.matches('[data-seo-page]')) {
        const direction = control.dataset.seoPage;
        list.paged += direction === 'next' ? 1 : -1;
        void objects().then(() => {
          q('#seo-objects-title')?.scrollIntoView?.({block:'nearest'});
          (q('[data-seo-page="'+direction+'"]:not(:disabled)') || q('[data-seo-page]:not(:disabled)'))?.focus();
        });
        return;
      }
      if (control.matches('[data-seo-edit]')) { edit(control.dataset.seoEdit, control); return; }
      if (control.matches('[data-seo-sitemap-regenerate]')) { void sitemapAction(control.form, true); return; }
      if (control.matches('[data-seo-backlink-add]')) { editBacklink(null, control); return; }
      if (control.matches('[data-seo-backlink-edit]')) { editBacklink((data.backlinks?.items || []).find(entry => String(entry.id) === control.dataset.seoBacklinkEdit), control); return; }
      if (control.matches('[data-seo-backlink-delete]')) void removeBacklink(control.dataset.seoBacklinkDelete, control);
    });
    on('keydown', event => {
      const current = event.target.closest?.('[data-seo-tab]');
      if (!current || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      const keys = TABS.map(([key]) => key), index = keys.indexOf(current.dataset.seoTab);
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? keys.length - 1 : (index + (event.key === 'ArrowRight' ? 1 : -1) + keys.length) % keys.length;
      show(keys[next], true);
    });
    on('submit', event => {
      const form = event.target;
      const action = form.matches('[data-seo-kpi-form]') ? addKpi : form.matches('[data-seo-sitemap-form]') ? sitemapAction
        : form.matches('[data-seo-llms-form]') ? saveLlms : form.matches('[data-seo-ai-policy-form]') ? savePolicy : null;
      if (!action) return;
      event.preventDefault(); void action(form);
    });
    on('change', event => {
      const form = event.target.form;
      if (form && DRAFTS.some(name => form.hasAttribute(name))) keepDraft(form);
      if (!event.target.matches('[data-seo-objects-type]')) return;
      list.type = event.target.value; list.paged = 1; void objects();
    });
    on('input', event => {
      if (event.target.form && DRAFTS.some(name => event.target.form.hasAttribute(name))) keepDraft(event.target.form);
      if (!event.target.matches('[data-seo-objects-search]')) return;
      clearTimeout(list.timer);
      const value = event.target.value.trim();
      list.timer = setTimeout(() => { if (value === list.search) return; list.search = value; list.paged = 1; void objects(); }, 350);
    });

    const ready = load();
    return {ready, busy:() => kpiBusy || !!saving || !!editing?.busy, destroy() { dead = true; events.abort(); reading?.abort(); list.controller?.abort(); clearTimeout(list.timer); charts()?.clear?.(host); }};
  }

  window.TriplanNextSeo = {mount};
})();
