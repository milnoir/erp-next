/* Each campaign's cost per lead with how its leads arrived (#1234) and the destinations they asked for (#1238): the
   « Par campagne » table of « Coûts & publicités » (ad-costs-page.js) and the Marketing dashboard's « Campagnes » block
   (hook dashboardRenderers, kind campaigns). Loaded with the shell so the block draws before the costs page is opened;
   every figure comes from the server. */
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
  const HEAD = ['Campagne', 'Plateforme', 'Dépense', 'Leads (voyageurs)', 'Réservations', 'Réservations Meta (clic 7 j)', 'Arrivée', 'Même destination', 'CPL'];
  const key = row => String(row.campaign_id || row.campaign || '');

  const arrival = row => {
    const onAd = Number(row.on_ad) || 0, later = Number(row.later) || 0;
    if (!onAd && !later) return '—';
    return '<span class="ad-costs-split" aria-hidden="true"><span style="width:'+Math.round(onAd / (onAd + later) * 100)+'%"></span></span>'
      +'<span aria-hidden="true">'+onAd+' + '+later+'</span><span class="sr-only">'+onAd+' sur la pub, '+later+' revenus plus tard</span>';
  };
  const toggle = (row, id, open) => '<button type="button" class="button compact ad-costs-dest-toggle" data-cpl-destinations="'+esc(key(row))+'" aria-expanded="'+open+'" aria-controls="'+id+'">'
    +esc(row.same_destination == null ? 'Non reconnue' : row.same_destination+' sur '+row.leads)+'<span class="sr-only"> : voir les destinations demandées</span><i class="fa-solid fa-chevron-down" aria-hidden="true"></i></button>';
  const detail = (row, id, open) => '<tr class="ad-costs-destinations" id="'+id+'"'+(open ? '' : ' hidden')+'><td colspan="'+HEAD.length+'"><span class="ad-costs-destinations-label">Destinations demandées'
    +(row.destination ? '' : ' · destination de la campagne non reconnue dans son nom')+'</span><ul>'
    +(row.destinations || []).map(item => {
      const own = item.id && item.id === row.destination_id;
      return '<li class="badge'+(own ? '' : ' neutral')+'"'+(item.title !== item.label ? ' title="'+esc(item.title)+'"' : '')+'>'+esc(item.label)
        +(own ? '<span class="sr-only"> (destination de la campagne)</span>' : '')+' <strong>'+esc(item.leads)+'</strong></li>';
    }).join('')+'</ul></td></tr>';
  // Compared with Meta (#1534): its bookings after an ad click are unknown (null) when a day of the period was not read.
  const cost = (item, currency) => item.cpl != null && item.cpl_low_sample
    ? '<td class="ad-costs-low">'+esc(unit(item.cpl, item.currency || currency))+'<small>trop peu de leads</small></td>'
    : '<td>'+esc(unit(item.cpl, item.currency || currency))+'</td>';
  /** One campaign's row, and the row of the destinations its leads asked for (id: that row's element id). */
  const row = (item, currency, id, open = false) => '<tr><td>'+esc(item.campaign)+'</td><td>'+esc(item.platform_label)+'</td><td>'+esc(spend(item))+'</td><td>'+esc(item.leads)+'</td><td>'+esc(Number(item.bookings) || 0)+'</td><td>'+esc(item.meta_bookings ?? '—')+'</td>'
    +'<td class="ad-costs-arrival">'+arrival(item)+'</td><td>'+(item.leads ? toggle(item, id, open) : '—')+'</td>'+cost(item, currency)+'</tr>'
    +(item.leads ? detail(item, id, open) : '');
  const legend = '<p class="ad-costs-legend"><span><span class="ad-costs-key" aria-hidden="true"></span>Sur la pub</span>'
    +'<span><span class="ad-costs-key is-later" aria-hidden="true"></span>Revenus plus tard (bio, recherche, adresse tapée), suivi depuis le 14/12/2026</span></p>';
  /** Above the table: when Meta was last read, and whether that day is still partial (text from the server). */
  const updated = data => data.meta_updated ? '<p class="ad-costs-remark">'+esc(data.meta_updated)+'</p>' : '';
  const note = ({rows = []}) => rows.some(item => item.platform === 'meta' && item.meta_bookings == null)
    ? '<p class="ad-costs-remark" role="note">« — » : réservations Meta non relevées sur toute la période.</p>' : '';
  /** Under the table: the note, the arrival legend and why the CRM and Meta differ. */
  const footer = (data, open = false) => note(data)+legend+'<details class="ad-costs-help"'+(open ? ' open' : '')+'><summary>Pourquoi le CRM et Meta diffèrent</summary><ul>'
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
  window.TriplanNextCampaignRows = {format:{money, unit, spend}, HEAD, row, updated, footer, flip};

  // The Marketing dashboard's block. A quiet refresh repaints it, so what was left open is kept by block id: the
  // destinations by campaign key, the help by HELP.
  const opened = new Map(), HELP = '?help';
  window.CrmNextHooks?.provide('dashboardRenderers', {campaigns:{
    html(payload, {id, title, empty}) {
      const rows = payload.rows || [];
      if (!rows.length) return empty('Aucune campagne sur cette période', 'Les campagnes apparaissent avec leur dépense publicitaire.');
      const open = opened.get(id) || new Set(), prefix = 'dashboard-campaigns-'+id+'-';
      return '<div class="ad-costs-table dashboard-campaigns">'+updated(payload)+'<div class="ad-costs-scroll" tabindex="0" role="region" aria-label="'+esc(title)+'"><table>'
        +'<thead><tr>'+HEAD.map(label => '<th scope="col">'+esc(label)+'</th>').join('')+'</tr></thead><tbody>'
        +rows.map((item, index) => row(item, payload.currency, prefix+index, open.has(key(item)))).join('')+'</tbody></table></div>'+footer(payload, open.has(HELP))+'</div>';
    },
    bind(content, {id}) {
      const click = event => {
        const open = opened.get(id) || new Set();
        // The browser opens or closes the help after this click.
        const help = event.target.closest('.ad-costs-help > summary')?.parentElement;
        if (help) { if (help.open) open.delete(HELP); else open.add(HELP); opened.set(id, open); return; }
        const button = event.target.closest('[data-cpl-destinations]');
        if (!button || !content.contains(button)) return;
        if (flip(button, content)) open.add(button.dataset.cplDestinations); else open.delete(button.dataset.cplDestinations);
        opened.set(id, open);
      };
      content.addEventListener('click', click);
      return () => content.removeEventListener('click', click);
    },
  }});
})();
