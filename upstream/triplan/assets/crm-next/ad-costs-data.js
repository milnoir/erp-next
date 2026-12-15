/* « Coûts & publicités » (#651): the production costs page's actions, unchanged (AdminAjaxHandler dashboard_cpl,
   dashboard_ad_rate_*, dashboard_ad_spend_*, dashboard_meta_ads_sync and CampaignReturns dashboard_marketing_returns).
   The server computes every figure and decides each right; this file only calls the actions and formats their values
   as the classic page does (marketing-cpl-block.js, campaign-returns-block.js). */
(() => {
  'use strict';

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

  const api = {
    cpl:(start, end, signal) => call('dashboard_cpl', {start, end}, signal),
    returns:(start, end, destination, signal) => call('dashboard_marketing_returns', {start, end, destination:String(destination || 0)}, signal),
    rate:signal => call('dashboard_ad_rate_get', {}, signal),
    saveRate:(rate, version) => call('dashboard_ad_rate_save', {rate, version}),
    spend:signal => call('dashboard_ad_spend_list', {}, signal),
    // Manual entries are in MAD, as on the classic form; Meta rows come from the sync only.
    saveSpend:fields => call('dashboard_ad_spend_save', {id:String(fields.id || ''), platform:fields.platform, campaign:fields.campaign, spend_date:fields.spend_date, amount:fields.amount, note:fields.note, currency:'MAD'}),
    deleteSpend:id => call('dashboard_ad_spend_delete', {id:String(id)}),
    syncMeta:() => call('dashboard_meta_ads_sync', {}),
  };

  // Formats of the classic page, value for value.
  const fr = (value, options) => Number(value).toLocaleString('fr-FR', options);
  // Amounts as the campaign rows show them (ad-costs-campaigns.js, loaded with the shell).
  const {money, unit, spend} = window.TriplanNextCampaignRows.format;
  const exchange = rate => fr(rate, {maximumFractionDigits:4}) + ' MAD';
  const frDate = iso => { const p = String(iso || '').split('-'); return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : String(iso || ''); };
  // Campaign returns: whole amounts, shares, ROAS and the median delay.
  const count = value => value == null ? '—' : fr(value);
  const whole = (value, currency) => value == null ? '—' : fr(Math.round(Number(value))) + ' ' + (currency || 'MAD');
  const wholeSpend = row => {
    const amounts = row?.spend_by_currency || {}, currencies = Object.keys(amounts);
    return currencies.length > 1 ? currencies.map(currency => whole(amounts[currency], currency)).join(' + ') : whole(row?.spend, row?.currency);
  };
  const share = value => {
    if (value == null) return '—';
    const percent = Number(value) * 100;
    return percent > 0 && percent < 0.1 ? '< 0,1 %' : fr(percent, {maximumFractionDigits:1}) + ' %';
  };
  const roas = value => value == null ? '—' : '× ' + fr(value, {minimumFractionDigits:2, maximumFractionDigits:2});
  /** Most travellers pay within the hour: hours up to two days, then days. */
  const delay = hours => hours == null ? '—' : hours < 1 ? '< 1 h' : hours < 48 ? Math.round(hours) + ' h' : fr(hours / 24, {maximumFractionDigits:1}) + ' j';

  const STEPS = [
    {key:'visitors', label:'Visiteurs', source:'site'}, {key:'views', label:'Consultations', source:'site'},
    {key:'clicks', label:'Clics « Réservez »', source:'site'}, {key:'leads', label:'Demandes', source:'crm'}, {key:'paid', label:'Payés', source:'crm'},
  ];
  /** Funnel slices: everything, all campaigns, each channel, each campaign. */
  const views = data => [
    {value:'all', label:'Toutes les demandes', group:'', row:data.overall},
    {value:'ads', label:'Publicité (toutes campagnes)', group:'', row:data.ads},
    ...(data.channels || []).map(row => ({value:String(row.key), label:row.label, group:'Canal', row})),
    ...(data.campaigns || []).map(row => ({value:String(row.key), label:row.campaign, group:'Campagne', row})),
  ];
  /** Each step's share of the previous one, only between steps of the same source. */
  const funnel = row => STEPS.map((step, i) => {
    const value = row ? row[step.key] : null, previous = i > 0 ? STEPS[i - 1] : null, before = previous && row ? row[previous.key] : null;
    return {...step, value, share:previous && previous.source === step.source && value != null && before > 0 ? value / before : null, first:!previous || previous.source !== step.source};
  });
  const notes = data => {
    const out = ['Demandes reçues sur la période, avec leurs paiements à ce jour. Encaissé : paiements enregistrés à ce jour, surtout des avances.'];
    if (data.provisional) out.push('Période récente : des demandes peuvent encore payer, chiffres provisoires.');
    const web = data.web || {};
    if (web.status !== 'ready') out.push(web.message || 'Étapes du site indisponibles.');
    else {
      const from = web.measured_from || {};
      if (from.views && from.views > data.start) out.push('Consultations mesurées depuis le ' + frDate(from.views) + '.');
      if (from.clicks && from.clicks > data.start) out.push('Clics « Réservez » mesurés depuis le ' + frDate(from.clicks) + '.');
      out.push('Étapes du site par canal : classement de Google Analytics.');
    }
    if (data.ledger_other_currencies > 0) out.push(data.ledger_other_currencies + ' paiement(s) dans une autre devise non compté(s) dans l’encaissé.');
    return out;
  };

  window.TriplanNextAdCosts = {...api, call, format:{money, unit, spend, exchange, frDate, count, whole, wholeSpend, share, roas, delay}, views, funnel, notes};
})();
