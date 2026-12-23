/* Each campaign's cost per lead with its products (#1601), how its leads arrived (#1234) and the destinations they
   asked for (#1238): the « Par campagne » table of « Coûts & publicités » (ad-costs-page.js) and the Marketing
   dashboard's « Campagnes » block (hook dashboardRenderers, kind campaigns). Loaded with the shell so the block draws
   before the costs page is opened; every figure comes from the server. */
(() => {
  'use strict';
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const fr = (value, options) => Number(value).toLocaleString('fr-FR', options);
  const money = (value, currency) => fr(Math.round((Number(value) || 0) * 100) / 100) + ' ' + (currency || 'MAD');
  const unit = (value, currency) => value == null ? '—' : money(value, currency);
  const spend = row => {
    const amounts = row?.spend_by_currency || {}, currencies = Object.keys(amounts);
    return currencies.length > 1 ? currencies.map(currency => money(amounts[currency], currency)).join(' + ') : money(row?.spend, row?.currency);
  };
  const icon = name => '<i class="fa-solid fa-'+name+'" aria-hidden="true"></i>';
  /** One CRM action (admin-ajax); a refusal throws the server's message with its status and data. */
  async function call(action, fields = {}, signal) {
    const config = window.TriplanNextConfig || {}, url = new URL(config.ajaxUrl || '', location.href);
    if (!config.ajaxUrl || !config.nonce || url.origin !== location.origin) throw Error('Session indisponible. Reconnectez-vous.');
    let response, result;
    try {
      response = await fetch(url.href, {method:'POST', credentials:'same-origin', cache:'no-store', signal, body:new URLSearchParams({...fields, action, nonce:config.nonce})});
      result = await response.json().catch(() => null);
    } catch (error) {
      if (error.name === 'AbortError') throw error;
      throw Error('Connexion impossible. Réessayez.');
    }
    if (!response.ok || result?.success !== true) {
      const error = Error(result?.data?.message || (response.status === 403 && !result ? 'Session expirée. Rechargez la page.' : 'Données indisponibles. Réessayez.'));
      error.status = response.status; error.data = result?.data || null;
      throw error;
    }
    return result.data ?? {};
  }
  const HEAD = ['Campagne', 'Produit', 'Plateforme', 'Dépense', 'Leads (voyageurs)', 'Réservations', 'Réservations Meta (clic 7 j)', 'Arrivée', 'Même destination', 'CPL'];
  const key = row => String(row.campaign_id || row.campaign || '');
  const campaignKey = row => (row.platform || '')+'|'+key(row);

  /** The campaign's products (chosen by hand, else read in its name), by full title: the short name of « Bin El Ouidane
      & Grand Cascade Ouzoud » would look wrong beside the campaign « OUZOUD ». Without any it is flagged: « Associer » for who may choose, else « À associer ». */
  const product = (row, can) => {
    const items = row.products || [], attribute = 'data-campaign-products="'+esc(campaignKey(row))+'"';
    if (row.needs_product) return '<span class="ad-costs-product">'+(can
      ? '<button type="button" class="button compact is-warning" '+attribute+'>'+icon('triangle-exclamation')+'<span>Associer<span class="sr-only"> la campagne '+esc(row.campaign)+' à un produit</span></span></button>'
      : '<span class="badge is-warning">À associer</span>')+'</span>';
    return '<span class="ad-costs-product">'+(items.length ? '<span>'+items.map(item => esc(item.title)).join('<br>')+'</span>' : '<span class="is-none">Aucun produit</span>')
      +(can ? '<button type="button" class="icon-button" '+attribute+' aria-label="Modifier le produit de la campagne '+esc(row.campaign)+'" title="Modifier">'+icon('pen')+'</button>' : '')+'</span>';
  };

  const arrival = row => {
    const onAd = Number(row.on_ad) || 0, later = Number(row.later) || 0;
    if (!onAd && !later) return '—';
    return '<span class="ad-costs-split" aria-hidden="true"><span style="width:'+Math.round(onAd / (onAd + later) * 100)+'%"></span></span>'
      +'<span aria-hidden="true">'+onAd+' + '+later+'</span><span class="sr-only">'+onAd+' sur la pub, '+later+' revenus plus tard</span>';
  };
  // Hidden by the « À associer » filter.
  const settled = row => row.needs_product ? '' : ' is-settled';
  const toggle = (row, id, open) => '<button type="button" class="button compact ad-costs-dest-toggle" data-cpl-destinations="'+esc(key(row))+'" aria-expanded="'+open+'" aria-controls="'+id+'">'
    +(row.same_destination == null ? 'Voir<span class="sr-only"> les destinations demandées</span>' : esc(row.same_destination+' sur '+row.leads)+'<span class="sr-only"> : voir les destinations demandées</span>')+icon('chevron-down')+'</button>';
  const detail = (row, id, open) => '<tr class="ad-costs-destinations'+settled(row)+'" id="'+id+'"'+(open ? '' : ' hidden')+'><td colspan="'+HEAD.length+'"><span class="ad-costs-destinations-label">Destinations demandées</span><ul>'
    +(row.destinations || []).map(item => {
      const own = item.id && (row.destination_ids || []).includes(item.id);
      return '<li class="badge'+(own ? '' : ' neutral')+'"'+(item.title !== item.label ? ' title="'+esc(item.title)+'"' : '')+'>'+esc(item.label)
        +(own ? '<span class="sr-only"> (destination de la campagne)</span>' : '')+' <strong>'+esc(item.leads)+'</strong></li>';
    }).join('')+'</ul></td></tr>';
  // Compared with Meta (#1534): its bookings after an ad click are unknown (null) when a day of the period was not read.
  const cost = (item, currency) => item.cpl != null && item.cpl_low_sample
    ? '<td class="ad-costs-low">'+esc(unit(item.cpl, item.currency || currency))+'<small>trop peu de leads</small></td>'
    : '<td>'+esc(unit(item.cpl, item.currency || currency))+'</td>';
  // Its status and budget in Meta, and the three actions (#1602): ad-costs-campaign-actions.js.
  const actions = () => window.TriplanNextCampaignActions;
  /** One campaign's row, and the row of the destinations its leads asked for (id: that row's element id). */
  const row = (item, currency, id, {open = false, can = false} = {}) => '<tr class="ad-costs-campaign'+settled(item)+'"><td>'+esc(item.campaign)+(actions()?.cell(item) || '')+'</td><td>'+product(item, can)+'</td><td>'+esc(item.platform_label)+'</td><td>'+esc(spend(item))+'</td><td>'+esc(item.leads)+'</td><td>'+esc(Number(item.bookings) || 0)+'</td><td>'+esc(item.meta_bookings ?? '—')+'</td>'
    +'<td class="ad-costs-arrival">'+arrival(item)+'</td><td>'+(item.leads ? toggle(item, id, open) : '—')+'</td>'+cost(item, currency)+'</tr>'
    +(item.leads ? detail(item, id, open) : '');
  const legend = '<p class="ad-costs-legend"><span><span class="ad-costs-key" aria-hidden="true"></span>Sur la pub</span>'
    +'<span><span class="ad-costs-key is-later" aria-hidden="true"></span>Revenus plus tard (bio, recherche, adresse tapée), suivi depuis le 14/12/2026</span></p>';
  /** Above the table: when Meta was last read, and whether that day is still partial (text from the server). */
  const updated = data => data.meta_updated ? '<p class="ad-costs-remark">'+esc(data.meta_updated)+'</p>' : '';
  /** Above the table (#1601): that text, and the filter on the campaigns no product is known for. */
  const tools = (data, rows) => '<div class="ad-costs-campaign-tools">'+updated(data)+(actions()?.remark(rows) || '')+(rows.length ? '<button type="button" class="button compact" data-campaigns-todo aria-pressed="false">À associer <span class="ad-costs-count">'
    +rows.filter(item => item.needs_product).length+'</span></button>' : '')+'</div>';
  /** Every campaign's rows; with nothing left to associate, what the filter shows. */
  const body = (rows, currency, prefix, {can = false, open = () => false} = {}) => rows.map((item, index) => row(item, currency, prefix+index, {open:open(key(item)), can})).join('')
    +(rows.length && !rows.some(item => item.needs_product) ? '<tr class="ad-costs-todo-empty"><td colspan="'+HEAD.length+'" class="ad-costs-empty">Chaque campagne a un produit ou « Aucun produit ».</td></tr>' : '');
  /** Applies the filter within scope: the pressed button and the rows it leaves (ad-costs-campaigns.css). */
  function filter(scope, on) {
    const button = scope.querySelector('[data-campaigns-todo]');
    button?.setAttribute('aria-pressed', String(on));
    button?.closest('.ad-costs-table').classList.toggle('is-todo', on);
  }
  /** After a choice redrew the table: the same campaign's button, else the next one the filter shows. */
  function refocus(scope, id) {
    if (document.activeElement && document.activeElement !== document.body) return;
    const shown = [...scope.querySelectorAll('[data-campaign-products]')].filter(button => !button.closest('.is-todo .is-settled'));
    (shown.find(button => button.dataset.campaignProducts === id) || shown[0] || scope.querySelector('[data-campaigns-todo]'))?.focus({preventScroll:true});
  }
  const note = ({rows = []}) => rows.some(item => item.platform === 'meta' && item.meta_bookings == null)
    ? '<p class="ad-costs-remark" role="note">« — » : réservations Meta non relevées sur toute la période.</p>' : '';
  /** Under the table: the note, the arrival legend and why the CRM and Meta differ. */
  const footer = (data, open = false) => note(data)+(actions()?.missing(data.rows || []) || '')+legend+'<details class="ad-costs-help"'+(open ? ' open' : '')+'><summary>Pourquoi le CRM et Meta diffèrent</summary><ul>'
    +'<li>Meta compte des réservations ; un lead du CRM est un voyageur.</li>'
    +'<li>« Réservations Meta » : celles faites dans les 7 jours après un clic sur la pub. Le total affiché dans Meta ajoute les personnes qui ont seulement vu la pub.</li>'
    +'<li>Les leads supprimés par l’équipe ne sont pas comptés dans le CRM.</li></ul></details>';
  /** Opens or closes the destinations row a « Même destination » button controls, within scope; returns whether it is open. */
  function flip(button, scope) {
    const open = button.getAttribute('aria-expanded') !== 'true';
    button.setAttribute('aria-expanded', String(open));
    const target = scope.querySelector('#'+button.getAttribute('aria-controls')); // ids built here: letters, digits, - and _
    if (target) target.hidden = !open;
    return open;
  }

  /** Chooses, changes or removes a campaign's products (#1601, CampaignProducts). `saved` redraws the figures. */
  function associate(row, {notice = () => {}, saved = () => {}} = {}) {
    const send = (operation, fields, signal) => call('triplan_campaign_products', {operation, platform:row.platform || '', campaign_id:row.campaign_id || '', campaign:row.campaign || '', ...fields}, signal);
    const loading = new AbortController(), dialog = document.createElement('dialog'), q = selector => dialog.querySelector(selector);
    let current = '', busy = false;
    dialog.className = 'campaign-products-dialog';
    dialog.setAttribute('aria-labelledby', 'campaign-products-title');
    dialog.innerHTML = '<div class="dialog-header"><h2 id="campaign-products-title">Produit de la campagne</h2><button type="button" class="icon-button" data-close aria-label="Fermer">'+icon('xmark')+'</button></div>'
      +'<form novalidate><p class="campaign-products-name"><strong>'+esc(row.campaign)+'</strong>'+(row.product_source === 'name' ? '<span>Reconnu dans le nom : '+esc((row.products || []).map(item => item.title).join(', '))+'</span>' : '')+'</p>'
      +'<div class="dialog-fields" data-fields aria-busy="true"><span class="skeleton-bar"></span><span class="skeleton-bar"></span><span class="skeleton-bar"></span></div>'
      +'<p class="form-error" role="alert" data-error hidden></p>'
      +'<div class="dialog-actions"><button type="button" class="button" data-remove hidden>Retirer le choix</button><button type="button" class="button" data-close>Annuler</button><button type="submit" class="button primary" disabled>Enregistrer</button></div></form>';
    const form = q('form'), fields = q('[data-fields]'), none = () => q('[name="none"]');
    const fail = message => { q('[data-error]').textContent = message; q('[data-error]').hidden = !message; };
    const chosen = () => none()?.checked ? 'none' : [...fields.querySelectorAll('[name="products"] option:checked, [name="family"]:checked')].map(input => input.value).join(',');
    // « Aucun produit » excludes the others; nothing changes while a choice is being saved.
    function lock() {
      fields.querySelectorAll('select, [name="family"]').forEach(input => { input.disabled = busy || none().checked; });
      if (none()) none().disabled = busy;
      dialog.querySelectorAll('button[data-close], button[data-remove], button[type="submit"]').forEach(button => { button.disabled = busy; });
      q('[type="submit"]').disabled = busy || !none();
      window.PrototypeControls?.enhance?.(fields);
    }
    function render(options) {
      current = options.choice || '';
      // Without a choice, the product read in the name is ready to be completed.
      const selected = new Set(current ? current.split(',') : (row.products || []).map(item => item.type+':'+item.id));
      const box = (name, value, label) => '<label><input type="checkbox" name="'+name+'" value="'+esc(value)+'"'+(selected.has(value) ? ' checked' : '')+'><span>'+esc(label)+'</span></label>';
      window.PrototypeControls?.release?.(fields);
      fields.innerHTML = (options.groups || []).map(group => '<label class="field"><span>'+esc(group.label)+'</span><select name="products" multiple data-placeholder="Choisir…" aria-label="'+esc(group.label)+'">'
        +group.items.map(item => '<option value="'+esc(item.value)+'"'+(selected.has(item.value) ? ' selected' : '')+'>'+esc(item.label)+'</option>').join('')+'</select></label>').join('')
        +'<div class="campaign-products-boxes">'+(options.families || []).map(item => box('family', item.value, item.label)).join('')+box('none', 'none', 'Aucun produit (notoriété, reciblage)')+'</div>';
      fields.removeAttribute('aria-busy');
      q('[data-remove]').hidden = !current;
      lock();
    }
    async function load() {
      try {
        const options = await send('options', {}, loading.signal);
        if (dialog.isConnected) render(options);
      } catch (error) {
        if (error.name === 'AbortError' || !dialog.isConnected) return;
        fields.removeAttribute('aria-busy');
        if (!none()) fields.innerHTML = '<button type="button" class="button" data-retry>Réessayer</button>';
        fail(error.message);
      }
    }
    async function save(choice) {
      if (busy) return;
      busy = true; fail(''); lock();
      try {
        await send('save', {choice, expected:current});
        busy = false;
        dialog.close();
        notice(choice === '' ? 'Choix retiré : le CRM lit de nouveau le nom de la campagne.' : choice === 'none' ? 'Campagne marquée « Aucun produit ».' : 'Campagne associée.');
        saved();
      } catch (error) {
        busy = false; lock(); fail(error.message);
        if (error.status === 409) await load(); // the choice someone else saved meanwhile
      }
    }
    dialog.addEventListener('click', event => {
      const button = event.target.closest('button');
      if (button?.hasAttribute('data-close')) dialog.close();
      else if (button?.hasAttribute('data-remove')) void save('');
      else if (button?.hasAttribute('data-retry')) { fail(''); void load(); }
    });
    dialog.addEventListener('change', event => { fail(''); if (event.target === none()) lock(); });
    dialog.addEventListener('cancel', event => { if (busy) event.preventDefault(); });
    form.addEventListener('submit', event => {
      event.preventDefault();
      const choice = chosen();
      if (choice) void save(choice); else fail('Choisissez un produit ou « Aucun produit ».');
    });
    dialog.addEventListener('close', () => { loading.abort(); window.PrototypeControls?.release?.(fields); dialog.remove(); }, {once:true});
    document.body.append(dialog);
    dialog.showModal();
    void load();
  }
  window.TriplanNextCampaignRows = {format:{money, unit, spend}, call, HEAD, body, tools, footer, flip, filter, refocus, associate, campaignKey};

  // The Marketing dashboard's block. A quiet refresh repaints it, so what was left open is kept by block id: the
  // destinations by campaign key, the help by HELP, the « À associer » filter by TODO.
  const opened = new Map(), HELP = '?help', TODO = '?todo', ACTIONS = '?actions';
  // The same refresh can redraw the block while the dialog is open, or right after a choice: the figures then go to the
  // block shown now (`shownBlocks`), and the control that had the focus gets it back (`held`, for that redraw only).
  const shownBlocks = new Map(), held = new Map();
  const draw = (payload, id, title) => {
    const rows = payload.rows || [], open = opened.get(id) || new Set();
    return tools(payload, rows)+'<div class="ad-costs-scroll" tabindex="0" role="region" aria-label="'+esc(title)+'"><table>'
      +'<thead><tr>'+HEAD.map(label => '<th scope="col">'+esc(label)+'</th>').join('')+'</tr></thead><tbody>'
      +body(rows, payload.currency, 'dashboard-campaigns-'+id+'-', {can:payload.can_associate === true, open:value => open.has(value)})+'</tbody></table></div>'+footer(payload, open.has(HELP));
  };
  window.CrmNextHooks?.provide('dashboardRenderers', {campaigns:{
    html(payload, {id, title, empty}) {
      if (!(payload.rows || []).length) return empty('Aucune campagne sur cette période', 'Les campagnes apparaissent avec leur dépense publicitaire.');
      return '<div class="ad-costs-table dashboard-campaigns">'+draw(payload, id, title)+'</div>';
    },
    bind(content, {id, payload}) {
      let shown = payload;
      const table = content.querySelector('.dashboard-campaigns'), keep = (value, on) => {
        const open = opened.get(id) || new Set();
        if (on) open.add(value); else open.delete(value);
        opened.set(id, open);
      };
      const filtered = () => (opened.get(id) || new Set()).has(TODO);
      if (table) filter(table, filtered());
      const block = {range:payload.range, repaint(data, campaign) {
        shown = {...payload, rows:data.campaigns || [], currency:data.currency, meta_updated:data.meta_updated};
        table.innerHTML = draw(shown, id, content.querySelector('.ad-costs-scroll').getAttribute('aria-label'));
        filter(table, filtered());
        actions()?.sync(table);
        refocus(table, campaign);
      }};
      if (table) shownBlocks.set(id, block);
      if (table && held.has(id)) {
        if (held.get(id) === TODO) table.querySelector('[data-campaigns-todo]').focus({preventScroll:true});
        else if (held.get(id).startsWith(ACTIONS)) actions()?.focus(held.get(id).slice(ACTIONS.length));
        else refocus(table, held.get(id));
      }
      if (table) actions()?.sync(table);
      // The costs action gives the same rows for the block's period: the figures after a choice come from the server.
      async function reread(campaign) {
        const range = shownBlocks.get(id)?.range;
        if (!range) return;
        try {
          const data = await call('dashboard_cpl', {start:range.start, end:range.end}), now = shownBlocks.get(id);
          // Another period chosen meanwhile was read after the choice: it is already right.
          if (now?.range.start === range.start && now.range.end === range.end) now.repaint(data, campaign);
        } catch { if (shownBlocks.has(id)) window.CrmNextWorkspace?.notify?.('Choix enregistré. Rechargez la page pour voir les chiffres à jour.'); }
      }
      const click = event => {
        // The browser opens or closes the help after this click.
        const help = event.target.closest('.ad-costs-help > summary')?.parentElement;
        if (help) { keep(HELP, !help.open); return; }
        const button = event.target.closest('button');
        if (!button || !content.contains(button)) return;
        if (button.dataset.cplDestinations !== undefined) keep(button.dataset.cplDestinations, flip(button, content));
        else if (button.hasAttribute('data-campaigns-todo')) { keep(TODO, !filtered()); filter(table, filtered()); }
        else if (button.dataset.campaignProducts !== undefined) {
          const campaign = shown.rows.find(item => campaignKey(item) === button.dataset.campaignProducts);
          if (campaign) associate(campaign, {notice:text => window.CrmNextWorkspace?.notify?.(text), saved:() => void reread(campaignKey(campaign))});
        }
      };
      content.addEventListener('click', click);
      return () => {
        const focus = content.contains(document.activeElement) ? document.activeElement : null;
        const control = focus?.hasAttribute('data-campaigns-todo') ? TODO : focus?.dataset.campaignActions ? ACTIONS+focus.dataset.campaignActions : focus?.dataset.campaignProducts;
        // The redraw follows at once; later (another page or period) the focus is not taken.
        if (control) { held.set(id, control); queueMicrotask(() => held.delete(id)); }
        if (shownBlocks.get(id) === block) shownBlocks.delete(id);
        content.removeEventListener('click', click);
      };
    },
  }});
})();
