/* « Coûts & publicités » (#651), full width: the four blocks of the production page, in its order. The dollar cost and
   the spend list are edited by administrators only (options.canEdit, the server decides again); the cost per lead and
   the campaign returns read their own period, kept on this device. Every figure comes from the server
   (window.TriplanNextAdCosts); nothing is recomputed here. */
(() => {
  'use strict';
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon = (name, set = 'solid') => '<i class="fa-'+set+' fa-'+name+'" aria-hidden="true"></i>';
  const STORE = 'crm-next-ad-costs';
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const MONTHS = ['Janvier','Février','Mars','Avril','Mai','Juin','Juillet','Août','Septembre','Octobre','Novembre','Décembre'];
  const pad = n => String(n).padStart(2, '0');
  const iso = date => date.getFullYear()+'-'+pad(date.getMonth() + 1)+'-'+pad(date.getDate());
  const shown = value => window.TriplanNextFormat?.date(value) || value;
  const rangeText = range => shown(range.start)+' — '+shown(range.end);
  // An enhanced select or date field takes focus on its visible control.
  const focusField = field => (field?.matches('select') && field.nextElementSibling?.querySelector('.dropdown-toggle') || field?.classList.contains('date-native') && field.nextElementSibling || field)?.focus();

  function saved() {
    try { const value = JSON.parse(localStorage.getItem(STORE) || '{}'); return value && typeof value === 'object' ? value : {}; } catch { return {}; }
  }
  const validRange = range => range && ISO.test(range.start) && ISO.test(range.end) && range.start <= range.end ? {start:range.start, end:range.end} : null;

  function mount(host, options = {}) {
    const data = options.data || window.TriplanNextAdCosts, F = data.format;
    const notice = options.notice || (() => {});
    const confirm = options.confirm || (spec => window.CrmConfirm.open(spec));
    const canEdit = options.canEdit === true;
    const destinations = Array.isArray(options.destinations) ? options.destinations : [];
    const today = options.today ? new Date(options.today+'T12:00:00') : new Date();
    const prefs = saved();
    // Defaults of the classic page: the month to date, and the last 90 days for the returns.
    const cplRange = validRange(prefs.cpl) || {start:iso(new Date(today.getFullYear(), today.getMonth(), 1)), end:iso(today)};
    const returnsState = {...(validRange(prefs.returns) || {start:iso(new Date(today.getTime() - 89 * 86400000)), end:iso(today)}),
      destination:destinations.some(item => String(item.value) === String(prefs.returns?.destination)) ? String(prefs.returns.destination) : '0',
      view:typeof prefs.returns?.view === 'string' ? prefs.returns.view : 'ads'};
    const store = () => { try { localStorage.setItem(STORE, JSON.stringify({cpl:cplRange, returns:returnsState})); } catch { /* private mode */ } };
    const loads = {};
    let rate = {settings:null, error:'', failed:false, saving:false}, spendRows = [], platforms = {}, editing = null, syncing = false, returnsData = null, campaigns = [], todo = false, destroyed = false;
    const pickers = [];

    const block = (key, title, tools = '') => '<section class="dashboard-block ad-costs-block" data-ad-costs-block="'+key+'" aria-labelledby="ad-costs-'+key+'-title" aria-busy="true">'
      +'<header><div class="dashboard-block-heading"><h2 id="ad-costs-'+key+'-title">'+esc(title)+'</h2></div>'+(tools ? '<div class="ad-costs-tools">'+tools+'</div>' : '')+'</header>'
      +'<div class="dashboard-block-content" data-part="'+key+'"><span class="skeleton-bar"></span><span class="skeleton-bar"></span></div></section>';
    const range = (key, label, value) => '<label class="dashboard-header-date ad-costs-range"><span>'+icon('calendar')+'<input readonly name="'+key+'-range" aria-label="'+esc(label)+'" value="'+esc(rangeText(value))+'"></span></label>';
    const destinationSelect = '<label class="ad-costs-select"><span class="sr-only">Destination</span><select name="returns-destination" aria-label="Destination"><option value="0">Toutes les destinations</option>'
      +destinations.map(item => '<option value="'+esc(item.value)+'"'+(String(item.value) === returnsState.destination ? ' selected' : '')+'>'+esc(item.label)+'</option>').join('')+'</select></label>';
    const sync = canEdit ? '<span class="ad-costs-sync-status" data-sync-status role="status"></span><button type="button" class="button compact" data-ad-costs-sync>'+icon('meta', 'brands')+'<span>Synchroniser Meta (30 j)</span></button>' : '';

    host.innerHTML = '<div class="ad-costs-page"><div class="ad-costs">'
      +(options.dashboardUrl ? '<a class="ad-costs-back" href="'+esc(options.dashboardUrl)+'">'+icon('arrow-left')+'<span>Retour au Dashboard Marketing</span></a>' : '')
      +block('rate', 'Coût d’acquisition du dollar')
      +block('cpl', 'Coût par lead', range('cpl', 'Période · Coût par lead', cplRange))
      +block('returns', 'Rentabilité des campagnes', range('returns', 'Période · Rentabilité des campagnes', returnsState)+destinationSelect)
      +block('spend', 'Dépenses publicitaires', sync)
      +'</div></div>';
    const q = selector => host.querySelector(selector), part = key => q('[data-part="'+key+'"]'), section = key => q('[data-ad-costs-block="'+key+'"]');
    const busy = (key, value) => section(key).setAttribute('aria-busy', String(value));
    const failure = (key, message) => '<div class="ad-costs-failure" role="alert"><p>'+icon('circle-exclamation')+'<span>'+esc(message)+'</span></p><button type="button" class="button compact" data-ad-costs-retry="'+key+'">Réessayer</button></div>';

    /** One request per block at a time: a newer one aborts the previous; an aborted one changes nothing. */
    async function load(key, request, render) {
      loads[key]?.abort();
      const controller = loads[key] = new AbortController();
      busy(key, true);
      section(key).classList.add('is-loading');
      try {
        const result = await request(controller.signal);
        if (controller.signal.aborted || destroyed) return;
        render(result);
      } catch (error) {
        if (error.name === 'AbortError' || controller.signal.aborted || destroyed) return;
        render(null, error);
      } finally {
        if (loads[key] === controller) { busy(key, false); section(key).classList.remove('is-loading'); delete loads[key]; }
      }
    }

    // --- Dollar cost -------------------------------------------------------------------------------------------
    function renderRate(keep = true) {
      const root = part('rate'), input = root.querySelector('[name="rate"]');
      const loaded = rate.settings?.current ? String(rate.settings.current.rate).replace('.', ',') : '';
      // A value being typed survives a reread, not a save or a conflict.
      const draft = keep && input && input.value !== input.defaultValue ? input.value : null, focused = document.activeElement === input;
      if (rate.failed && !rate.settings) { root.innerHTML = failure('rate', rate.error || 'Impossible de charger le coût. Réessayez.'); return; }
      const current = rate.settings?.current;
      const history = rate.settings?.history || [];
      root.innerHTML = '<div class="ad-costs-rate">'
        +'<p class="ad-costs-rate-current">'+esc(current ? '1 USD = '+F.exchange(current.rate)+' · Depuis le '+F.frDate(current.effective_date) : 'Aucun coût enregistré. Les dépenses USD restent affichées en USD.')+'</p>'
        +(canEdit ? '<form class="ad-costs-rate-form" data-rate-form novalidate><label class="field"><span>Coût réel de 1 USD</span><span class="ad-costs-affix"><span aria-hidden="true">1 USD =</span>'
          +'<input name="rate" type="text" inputmode="decimal" maxlength="10" autocomplete="off" value="'+esc(loaded)+'" aria-describedby="ad-costs-rate-help ad-costs-rate-error" aria-invalid="'+(rate.error ? 'true' : 'false')+'"'+(rate.saving ? ' disabled' : '')+'>'
          +'<span aria-hidden="true">MAD</span></span></label><button type="submit" class="button primary"'+(rate.saving ? ' disabled' : '')+'>'+(rate.saving ? 'Enregistrement…' : 'Enregistrer')+'</button></form>' : '')
        +'<p class="ad-costs-help" id="ad-costs-rate-help">Le premier coût enregistré s’applique aussi aux dépenses USD antérieures. Les changements suivants s’appliquent à partir du jour de leur enregistrement ; les dates précédentes conservent leur coût.</p>'
        +'<p class="ad-costs-error" id="ad-costs-rate-error" role="alert"'+(rate.error ? '' : ' hidden')+'>'+icon('circle-exclamation')+'<span>'+esc(rate.error)+'</span></p>'
        +(history.length ? '<details class="ad-costs-history"><summary>Historique des coûts</summary><ul>'+history.map((row, index) => {
          let label = 'Depuis le '+F.frDate(row.effective_date);
          if (index === history.length - 1) label += ' · dates antérieures : '+F.exchange(row.initial_rate || row.rate)+' / USD';
          return '<li><span>'+esc(label)+'</span><strong>'+esc(F.exchange(row.rate)+' / USD')+'</strong></li>';
        }).join('')+'</ul></details>' : '')
        +(rate.failed ? '<button type="button" class="button compact" data-ad-costs-retry="rate">Réessayer</button>' : '')
        +'</div>';
      const next = root.querySelector('[name="rate"]');
      if (next && draft !== null) next.value = draft;
      if (next && focused) next.focus({preventScroll:true});
    }
    const loadRate = () => load('rate', signal => data.rate(signal), (settings, error) => {
      if (error) { rate = {...rate, failed:true, error:'Impossible de charger le coût. Réessayez.'}; }
      else rate = {...rate, settings, failed:false, error:''};
      renderRate();
    });
    async function saveRate(form) {
      const input = form.querySelector('[name="rate"]'), value = input.value.trim().replace(',', '.');
      if (rate.saving || !rate.settings) return;
      if (!/^\d{1,5}(?:\.\d{1,4})?$/.test(value) || Number(value) <= 0 || Number(value) > 10000) {
        rate.error = 'Saisissez un coût supérieur à 0, avec 4 décimales maximum.';
        renderRate(); part('rate').querySelector('[name="rate"]')?.focus();
        return;
      }
      rate = {...rate, saving:true, error:''}; renderRate();
      try {
        const settings = await data.saveRate(value, rate.settings.version);
        if (destroyed) return;
        rate = {...rate, settings, saving:false, error:''}; renderRate(false);
        notice('Coût enregistré à partir du '+F.frDate(settings.today)+'.');
        // Converted amounts change everywhere on the page.
        loadCpl(); loadReturns(); loadSpend();
      } catch (error) {
        if (destroyed) return;
        // A conflict (409) brings the saved cost back: it replaces the value typed.
        rate = {...rate, saving:false, error:error.message || 'Erreur réseau. Réessayez.', settings:error.data?.settings || rate.settings};
        renderRate(!error.data?.settings);
      }
    }

    // --- Cost per lead -----------------------------------------------------------------------------------------
    const metric = (label, value, hint = '') => '<div class="dashboard-metric"><span>'+esc(label)+'</span><strong>'+esc(value)+'</strong>'+(hint ? '<small>'+esc(hint)+'</small>' : '')+'</div>';
    const table = (id, title, head, body, foot = '', after = '', before = '') => '<div class="ad-costs-table"><h3 id="'+id+'">'+esc(title)+'</h3>'+before+'<div class="ad-costs-scroll" tabindex="0" role="region" aria-labelledby="'+id+'"><table>'
      +'<thead><tr>'+head.map(label => '<th scope="col">'+esc(label)+'</th>').join('')+'</tr></thead><tbody>'+body+'</tbody>'+(foot ? '<tfoot>'+foot+'</tfoot>' : '')+'</table></div>'+after+'</div>';
    const emptyRow = (columns, text) => '<tr><td colspan="'+columns+'" class="ad-costs-empty">'+esc(text)+'</td></tr>';
    // Each campaign's row, arrival and requested destinations (#1234, #1238): shared with the Marketing dashboard.
    const R = window.TriplanNextCampaignRows;
    function renderCpl(result, error) {
      const root = part('cpl');
      if (error) { root.innerHTML = failure('cpl', 'Données indisponibles. Réessayez avec le sélecteur de période.'); return; }
      const currency = result.currency || 'MAD', overall = result.overall || {}, mixed = Object.keys(overall.spend_by_currency || {}).length > 1;
      const platformsRows = (result.platforms || []).map(row => '<tr><td>'+esc(row.label)+'</td><td>'+esc(F.spend(row))+'</td><td>'+esc(row.leads)+'</td><td>'+esc(F.unit(row.cpl, row.currency || currency))+'</td></tr>').join('');
      campaigns = result.campaigns || [];
      const campaignRows = R.body(campaigns, currency, 'ad-costs-destinations-', {can:canEdit});
      root.innerHTML = '<div class="dashboard-metrics ad-costs-metrics">'
        +metric('Dépense totale', F.spend({currency, ...overall}))+metric('Coût par visiteur', F.unit(overall.cpv, currency))+metric('Coût par lead', F.unit(overall.cpl, currency))
        +metric('Leads', String(overall.leads ?? 0))+metric('Clients', String(overall.clients || 0), 'Leads reçus et payés')+metric('Coût par client', F.unit(overall.cost_per_client, currency))+'</div>'
        +(mixed ? '<p class="ad-costs-note is-warning">'+icon('triangle-exclamation')+'<span>Cette période contient plusieurs devises. Les coûts unitaires ne sont pas calculés ensemble. Choisissez une période couverte par le coût USD → MAD enregistré.</span></p>' : '')
        +(overall.traffic?.message ? '<p class="ad-costs-note">'+esc(overall.traffic.message)+'</p>' : '')
        +'<p class="ad-costs-note">Événements Meta Purchase : <strong>'+esc(overall.purchases ?? 0)+'</strong> · Coût par événement : <strong>'+esc(F.unit(overall.cpp, currency))+'</strong></p>'
        +'<div class="ad-costs-tables is-stacked">'
        +table('ad-costs-platforms', 'Par plateforme', ['Plateforme', 'Dépense', 'Leads', 'CPL'], platformsRows || emptyRow(4, 'Aucune dépense sur la période'))
        +table('ad-costs-campaigns', 'Par campagne', R.HEAD, campaignRows || emptyRow(R.HEAD.length, 'Aucune campagne'), '', R.footer({rows:campaigns}), R.tools(result, campaigns))
        +'</div>';
      R.filter(root, todo);
      window.TriplanNextCampaignActions?.sync(root);
    }
    const loadCpl = () => load('cpl', signal => data.cpl(cplRange.start, cplRange.end, signal), renderCpl);

    // --- Campaign returns (#699) -------------------------------------------------------------------------------
    const steps = row => data.funnel(row).map(step => '<li class="ad-costs-step'+(step.source === 'crm' ? ' is-crm' : '')+'">'
      +(step.first ? '<span class="ad-costs-step-source">'+(step.source === 'crm' ? 'CRM' : 'Site (GA4)')+'</span>' : '')
      +'<span class="ad-costs-step-label">'+esc(step.label)+'</span><strong>'+esc(F.count(step.value))+'</strong>'
      +(step.share != null ? '<span class="ad-costs-step-share">'+esc(F.share(step.share))+'<span class="sr-only"> de l’étape précédente</span></span>' : '')+'</li>').join('');
    const cells = (row, currency) => [F.count(row.visitors), F.count(row.views), F.count(row.clicks), F.count(row.leads), F.count(row.paid), F.whole(row.received, currency)].map(value => '<td>'+esc(value)+'</td>').join('');
    const campaignRow = (row, currency, head) => '<tr>'+head+'<td>'+esc(F.wholeSpend(row))+'</td>'+cells(row, currency)
      +[F.whole(row.cpl, row.currency), F.whole(row.cost_per_paid, row.currency), F.roas(row.roas), F.share(row.paid_rate), F.delay(row.median_hours)].map(value => '<td>'+esc(value)+'</td>').join('')+'</tr>';
    const channelRow = (row, currency, head) => '<tr>'+head+cells(row, currency)+'<td>'+esc(F.share(row.paid_rate))+'</td><td>'+esc(F.delay(row.median_hours))+'</td></tr>';
    function viewSelect(list, chosen) {
      const groups = {};
      let html = '';
      for (const item of list) {
        const option = '<option value="'+esc(item.value)+'"'+(item === chosen ? ' selected' : '')+'>'+esc(item.label)+'</option>';
        if (!item.group) html += option; else groups[item.group] = (groups[item.group] || '')+option;
      }
      return html+Object.entries(groups).map(([group, items]) => '<optgroup label="'+esc(group)+'">'+items+'</optgroup>').join('');
    }
    function renderFunnel() {
      const list = data.views(returnsData), chosen = list.find(item => item.value === returnsState.view) || list[1];
      returnsState.view = chosen.value;
      const root = part('returns'), select = root.querySelector('[name="returns-view"]');
      select.innerHTML = viewSelect(list, chosen);
      window.PrototypeControls?.enhance?.(select.closest('.ad-costs-view'));
      root.querySelector('[data-returns-steps]').innerHTML = steps(chosen.row);
    }
    function renderReturns(result, error) {
      const root = part('returns');
      window.PrototypeControls?.release?.(root);
      if (error) { returnsData = null; root.innerHTML = failure('returns', error.message || 'Données indisponibles. Réessayez.'); return; }
      returnsData = result;
      const currency = result.currency || 'MAD', ads = result.ads || {};
      const campaigns = (result.campaigns || []).map(row => campaignRow(row, currency, '<th scope="row"><span class="ad-costs-name">'+esc(row.campaign)+'</span> <span class="ad-costs-platform">'+esc(row.platform_label)+'</span></th>')).join('');
      const channels = (result.channels || []).map(row => channelRow(row, currency, '<th scope="row">'+esc(row.label)+'</th>')).join('');
      root.innerHTML = '<div class="dashboard-metrics ad-costs-metrics">'
        +metric('Voyageurs payés', F.count(ads.paid), 'Venus des campagnes, avance payée')+metric('Coût par voyageur payé', F.whole(ads.cost_per_paid, ads.currency))
        +metric('Encaissé', F.whole(ads.received, currency), 'Net des remboursements')+metric('ROAS', F.roas(ads.roas), 'Encaissé ÷ dépense')
        +metric('Demande → payé', F.share(ads.paid_rate))+metric('Délai médian', F.delay(ads.median_hours), 'De la demande au 1er paiement')+'</div>'
        +'<ul class="ad-costs-notes">'+data.notes(result).map(text => '<li>'+esc(text)+'</li>').join('')+'</ul>'
        +'<section class="ad-costs-funnel" aria-labelledby="ad-costs-funnel-title"><div class="ad-costs-funnel-head"><h3 id="ad-costs-funnel-title">Entonnoir</h3>'
        +'<label class="ad-costs-view field"><span>Vue</span><select name="returns-view" aria-label="Vue de l’entonnoir"></select></label></div><ol class="ad-costs-steps" data-returns-steps></ol></section>'
        +table('ad-costs-returns-campaigns', 'Par campagne', ['Campagne', 'Dépense', 'Visiteurs', 'Consult.', 'Clics « Réservez »', 'Demandes', 'Payés', 'Encaissé', 'CPL', 'Coût / payé', 'ROAS', 'Demande → payé', 'Délai médian'],
          campaigns || emptyRow(13, 'Aucune dépense publicitaire sur la période'), campaignRow(ads, currency, '<th scope="row">Toutes les campagnes</th>'))
        +table('ad-costs-returns-channels', 'Par canal', ['Canal', 'Visiteurs', 'Consult.', 'Clics « Réservez »', 'Demandes', 'Payés', 'Encaissé', 'Demande → payé', 'Délai médian'],
          channels || emptyRow(9, 'Aucune demande sur la période'), channelRow(result.overall || {}, currency, '<th scope="row">Toutes les demandes</th>'));
      renderFunnel();
    }
    const loadReturns = () => load('returns', signal => data.returns(returnsState.start, returnsState.end, returnsState.destination, signal), renderReturns);

    // --- Spend list ---------------------------------------------------------------------------------------------
    function spendForm() {
      const options = Object.entries(platforms).map(([slug, label]) => '<option value="'+esc(slug)+'">'+esc(label)+'</option>').join('');
      // Checked here (the enhanced date field hides its native input): platform, date and amount are required.
      return '<form class="ad-costs-spend-form" data-spend-form novalidate>'
        +'<label class="field"><span>Plateforme</span><select name="platform" required>'+options+'</select></label>'
        +'<label class="field"><span>Campagne (utm_campaign)</span><input name="campaign" type="text" maxlength="191" placeholder="ex: ramadan_2026" autocomplete="off"></label>'
        +'<label class="field"><span>Date</span><input name="spend_date" type="date" required aria-required="true"></label>'
        +'<label class="field"><span>Montant (MAD)</span><input name="amount" type="number" step="0.01" min="0" placeholder="0" required aria-required="true"></label>'
        +'<label class="field ad-costs-wide"><span>Note</span><input name="note" type="text" maxlength="255" placeholder="optionnel" autocomplete="off"></label>'
        +'<div class="ad-costs-form-actions"><button type="submit" class="button primary" data-spend-submit>Ajouter</button><button type="button" class="button" data-spend-cancel hidden>Annuler</button></div>'
        +'<p class="ad-costs-error" data-spend-error role="alert" hidden></p></form>';
    }
    function spendList() {
      const body = spendRows.map(row => {
        const amount = F.money(row.reporting_amount != null ? row.reporting_amount : row.amount, row.reporting_currency || row.currency);
        // Meta rows belong to the sync; manual ones are edited by administrators.
        const actions = row.source === 'api' ? '<span class="badge neutral">Meta</span>' : canEdit
          ? '<div class="table-actions"><button type="button" class="icon-button" data-spend-edit="'+esc(row.id)+'" aria-label="Modifier la dépense du '+esc(F.frDate(row.spend_date))+'" title="Modifier">'+icon('pen')+'</button>'
            +'<button type="button" class="icon-button is-danger" data-spend-delete="'+esc(row.id)+'" aria-label="Supprimer la dépense du '+esc(F.frDate(row.spend_date))+'" title="Supprimer">'+icon('trash')+'</button></div>' : '';
        return '<tr'+(editing === row.id ? ' class="is-editing"' : '')+'><td>'+esc(F.frDate(row.spend_date))+'</td><td>'+esc(row.platform_label)+'</td><td>'+esc(row.campaign || '—')+'</td>'
          +'<td>'+esc(amount)+(row.usd_mad_rate != null ? '<small class="ad-costs-original">'+esc(F.money(row.amount, row.currency)+' × '+Number(row.usd_mad_rate).toLocaleString('fr-FR', {maximumFractionDigits:4}))+'</small>' : '')+'</td><td>'+actions+'</td></tr>';
      }).join('');
      return '<div class="ad-costs-scroll" tabindex="0" role="region" aria-label="Dépenses publicitaires"><table class="ad-costs-spend-table"><thead><tr><th scope="col">Date</th><th scope="col">Plateforme</th><th scope="col">Campagne</th><th scope="col">Montant</th><th scope="col"><span class="sr-only">Actions</span></th></tr></thead>'
        +'<tbody>'+(body || emptyRow(5, 'Aucune dépense enregistrée'))+'</tbody></table></div>';
    }
    function renderSpend(result, error) {
      const root = part('spend');
      if (error) {
        if (root.querySelector('[data-spend-list]')) root.querySelector('[data-spend-list]').innerHTML = failure('spend', error.message || 'Dépenses indisponibles. Réessayez.');
        else root.innerHTML = failure('spend', error.message || 'Dépenses indisponibles. Réessayez.');
        return;
      }
      spendRows = Array.isArray(result.rows) ? result.rows : [];
      if (result.platforms && typeof result.platforms === 'object') platforms = result.platforms;
      if (editing !== null && !spendRows.some(row => row.id === editing && row.source !== 'api')) resetForm();
      // The form is drawn once, so a draft survives every reread of the list.
      if (!root.querySelector('[data-spend-list]')) {
        root.innerHTML = (canEdit ? spendForm() : '')+'<div data-spend-list></div>';
        if (canEdit) window.PrototypeControls?.enhance?.(root.querySelector('[data-spend-form]'));
      }
      root.querySelector('[data-spend-list]').innerHTML = spendList();
    }
    const loadSpend = () => load('spend', signal => data.spend(signal), renderSpend);
    function resetForm() {
      editing = null;
      const form = part('spend').querySelector('[data-spend-form]');
      if (!form) return;
      for (const name of ['campaign', 'amount', 'note']) form.elements[name].value = '';
      form.querySelector('[data-spend-submit]').textContent = 'Ajouter';
      form.querySelector('[data-spend-cancel]').hidden = true;
      form.querySelector('[data-spend-error]').hidden = true;
      part('spend').querySelectorAll('tr.is-editing').forEach(row => row.classList.remove('is-editing'));
    }
    function edit(id) {
      const row = spendRows.find(item => item.id === id && item.source !== 'api'), form = part('spend').querySelector('[data-spend-form]');
      if (!row || !form) return;
      editing = row.id;
      if (![...form.elements.platform.options].some(option => option.value === row.platform)) form.elements.platform.insertAdjacentHTML('beforeend', '<option value="'+esc(row.platform)+'">'+esc(row.platform_label)+'</option>');
      form.elements.platform.value = row.platform; form.elements.campaign.value = row.campaign || ''; form.elements.spend_date.value = row.spend_date;
      form.elements.amount.value = row.amount; form.elements.note.value = row.note || '';
      window.PrototypeControls?.enhance?.(form);
      form.querySelector('[data-spend-error]').hidden = true;
      form.querySelector('[data-spend-submit]').textContent = 'Mettre à jour';
      form.querySelector('[data-spend-cancel]').hidden = false;
      part('spend').querySelectorAll('tbody tr').forEach(tr => tr.classList.toggle('is-editing', tr.querySelector('[data-spend-edit="'+row.id+'"]') !== null));
      form.scrollIntoView({block:'nearest'});
      focusField(form.elements.platform);
    }
    const refreshFigures = () => { loadSpend(); loadCpl(); loadReturns(); };
    async function submitSpend(form) {
      const error = form.querySelector('[data-spend-error]'), submit = form.querySelector('[data-spend-submit]');
      if (submit.disabled) return;
      error.hidden = true;
      const fields = Object.fromEntries(['platform', 'campaign', 'spend_date', 'amount', 'note'].map(name => [name, form.elements[name].value.trim()]));
      const missing = ['platform', 'spend_date', 'amount'].find(name => !fields[name] || name === 'amount' && !(Number(fields.amount) >= 0));
      if (missing) {
        error.innerHTML = icon('circle-exclamation')+'<span>Plateforme, date et montant requis.</span>';
        error.hidden = false;
        focusField(form.elements[missing]);
        return;
      }
      submit.disabled = true;
      try {
        await data.saveSpend({...fields, id:editing ?? ''});
        if (destroyed) return;
        notice(editing !== null ? 'Dépense mise à jour.' : 'Dépense enregistrée.');
        resetForm();
        refreshFigures();
      } catch (problem) {
        if (destroyed) return;
        error.innerHTML = icon('circle-exclamation')+'<span>'+esc(problem.message || 'Échec de l’enregistrement.')+'</span>';
        error.hidden = false;
      } finally { submit.disabled = false; }
    }
    async function remove(id) {
      const row = spendRows.find(item => item.id === id && item.source !== 'api');
      if (!row) return;
      const accepted = await confirm({title:'Supprimer cette dépense ?', message:F.frDate(row.spend_date)+' · '+row.platform_label+(row.campaign ? ' · '+row.campaign : '')+' · '+F.money(row.amount, row.currency), confirmLabel:'Supprimer', danger:true});
      if (!accepted || destroyed) return;
      try {
        await data.deleteSpend(id);
        if (destroyed) return;
        if (editing === id) resetForm();
        notice('Dépense supprimée.');
        refreshFigures();
      } catch (problem) { if (!destroyed) notice(problem.message || 'Suppression impossible.'); }
    }
    async function syncMeta(button) {
      if (syncing) return;
      const status = q('[data-sync-status]');
      syncing = true; button.disabled = true; status.textContent = 'Synchronisation…';
      try {
        const result = await data.syncMeta();
        if (destroyed) return;
        status.textContent = result.message || 'Terminé.';
        refreshFigures();
      } catch (problem) {
        if (!destroyed) status.textContent = problem.message || 'Échec de la synchronisation.';
      } finally { syncing = false; button.disabled = false; }
    }

    // --- Periods and events ---------------------------------------------------------------------------------------
    function picker(name, value, change) {
      const input = q('[name="'+name+'-range"]');
      if (!input || !window.jQuery?.fn?.daterangepicker) return;
      window.jQuery(input).daterangepicker({startDate:value.start, endDate:value.end, autoApply:true, autoUpdateInput:false, showDropdowns:true, opens:'left',
        locale:{format:'YYYY-MM-DD', firstDay:1, daysOfWeek:['Di','Lu','Ma','Me','Je','Ve','Sa'], monthNames:MONTHS}},
      (start, end) => { change(start.format('YYYY-MM-DD'), end.format('YYYY-MM-DD')); input.value = rangeText(value); });
      pickers.push(input);
    }
    picker('cpl', cplRange, (start, end) => { Object.assign(cplRange, {start, end}); store(); loadCpl(); });
    picker('returns', returnsState, (start, end) => { Object.assign(returnsState, {start, end}); store(); loadReturns(); });
    window.PrototypeControls?.enhance?.(section('returns').querySelector('.ad-costs-tools'));

    function click(event) {
      const target = event.target.closest('button');
      if (!target || !host.contains(target)) return;
      if (target.dataset.adCostsRetry) ({rate:loadRate, cpl:loadCpl, returns:loadReturns, spend:loadSpend})[target.dataset.adCostsRetry]?.();
      else if (target.hasAttribute('data-ad-costs-sync')) void syncMeta(target);
      else if (target.dataset.spendEdit) edit(Number(target.dataset.spendEdit));
      else if (target.dataset.spendDelete) void remove(Number(target.dataset.spendDelete));
      else if (target.hasAttribute('data-spend-cancel')) resetForm();
      else if (target.hasAttribute('data-cpl-destinations')) R.flip(target, part('cpl'));
      else if (target.hasAttribute('data-campaigns-todo')) { todo = !todo; R.filter(part('cpl'), todo); }
      else if (target.dataset.campaignProducts !== undefined) {
        const row = campaigns.find(item => R.campaignKey(item) === target.dataset.campaignProducts);
        if (row) R.associate(row, {notice, saved:async () => { await loadCpl(); if (!destroyed) R.refocus(part('cpl'), R.campaignKey(row)); }});
      }
    }
    function submit(event) {
      if (event.target.matches('[data-rate-form]')) { event.preventDefault(); void saveRate(event.target); }
      else if (event.target.matches('[data-spend-form]')) { event.preventDefault(); void submitSpend(event.target); }
    }
    function change(event) {
      const target = event.target;
      if (target.name === 'returns-destination') { returnsState.destination = target.value; store(); loadReturns(); }
      else if (target.name === 'returns-view' && returnsData) { returnsState.view = target.value; store(); renderFunnel(); }
    }
    function input(event) {
      if (event.target.name === 'rate' && rate.error) {
        rate.error = '';
        event.target.setAttribute('aria-invalid', 'false');
        const error = part('rate').querySelector('#ad-costs-rate-error');
        if (error) error.hidden = true;
      }
    }
    host.addEventListener('click', click);
    host.addEventListener('submit', submit);
    host.addEventListener('change', change);
    host.addEventListener('input', input);

    const reload = () => Promise.all([loadRate(), loadCpl(), loadReturns(), loadSpend()]);
    const ready = reload();
    return {
      ready,
      reload,
      destroy() {
        destroyed = true;
        Object.values(loads).forEach(controller => controller.abort());
        for (const node of pickers) { const instance = window.jQuery?.(node).data('daterangepicker'); instance?.remove(); }
        window.PrototypeControls?.release?.(host);
        host.removeEventListener('click', click); host.removeEventListener('submit', submit); host.removeEventListener('change', change); host.removeEventListener('input', input);
      },
    };
  }

  window.PrototypeAdCostsPage = {mount};
})();
