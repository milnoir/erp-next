/* « Marketing › Emails marketing » (#972): the reputation of each sending sub-domain over 7, 30 or 90 days, from the events
   Amazon SES reports (sent, delivery rate, hard bounces, complaints, day by day) and what its DNS publishes (DMARC policy,
   bounce domain), then the DMARC aggregate reports of the period, one line per sender, failures first. One read over triplan_marketing_email_reputation; the server computes every rate and tone. */
(() => {
  'use strict';
  const ACTION = 'triplan_marketing_email_reputation';
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon = name => '<i class="fa-solid fa-'+name+'" aria-hidden="true"></i>';
  const count = value => (Number(value) || 0).toLocaleString('fr-FR');
  const percent = (value, digits) => value === null || value === undefined ? '—' : Number(value).toLocaleString('fr-FR', {minimumFractionDigits:digits, maximumFractionDigits:digits})+'\u00a0%';
  const limit = value => Number(value).toLocaleString('fr-FR', {maximumFractionDigits:2})+'\u00a0%';
  const plural = (n, one, many) => count(n)+' '+(Number(n) > 1 ? many : one);
  const day = value => { const [y, m, d] = String(value).split('-').map(Number), text = new Date(y, m - 1, d).toLocaleDateString('fr-FR', {weekday:'short', day:'numeric', month:'short'}); return text.charAt(0).toUpperCase()+text.slice(1); };
  const STREAMS = {transactional:'Messages automatiques', marketing:'Marketing', business:'Marketing entreprises', inbox:'Boîte de réception'};
  const STATUS = {good:['Bon', 'circle-check'], watch:['À surveiller', 'triangle-exclamation'], bad:['Critique', 'circle-exclamation'], none:['Aucun envoi', 'circle-minus']};
  const DMARC = {none:'Surveillance (p=none)', quarantine:'Quarantaine (p=quarantine)', reject:'Rejet (p=reject)', missing:'Absent', invalid:'Enregistrement invalide', unknown:'Le DNS n’a pas répondu'};
  const DMARC_TONE = {none:'watch', quarantine:'good', reject:'good', missing:'bad', invalid:'bad', unknown:'none'};
  const MAIL_FROM = {ok:'MX et SPF d’Amazon SES publiés', missing:'Absent', unknown:'Le DNS n’a pas répondu'};
  const MAIL_FROM_TONE = {ok:'good', partial:'watch', missing:'bad', unknown:'none'};
  const SOURCE = {good:['Conforme', 'circle-check'], watch:['Échecs partiels', 'triangle-exclamation'], bad:['Non authentifié', 'circle-exclamation']};

  async function call(fields, signal) {
    const config = window.TriplanNextConfig || {}, url = new URL(config.ajaxUrl || '', location.href);
    if (!config.ajaxUrl || !config.nonce || url.origin !== location.origin) throw Error('Session indisponible. Reconnectez-vous.');
    let response, result;
    try {
      response = await fetch(url.href, {method:'POST', credentials:'same-origin', cache:'no-store', signal, body:new URLSearchParams({...fields, action:ACTION, nonce:config.nonce})});
      result = await response.json();
    } catch (error) {
      if (error.name === 'AbortError') throw error;
      throw Error('Réputation des envois indisponible. Réessayez.');
    }
    if (!response.ok || result?.success !== true || !result.data || typeof result.data !== 'object') throw Error(result?.data?.message || 'Réputation des envois indisponible. Réessayez.');
    return result.data;
  }

  function mount(host, options = {}) {
    const request = options.request || call, notice = options.notice || (() => {});
    const segments = () => window.TriplanSegments;
    let data = null, days = 30, busy = '', error = '', controller = null, releaseSegments = null, destroyed = false;

    host.innerHTML = '<div class="email-reputation-page"><div class="email-reputation" aria-busy="true">'
      +'<div class="email-reputation-tools page-toolbar"><span class="skeleton-bar email-reputation-skeleton-tools"></span></div>'
      +[0, 1].map(() => '<div class="card email-reputation-domain is-loading"><span class="skeleton-bar"></span><div class="email-reputation-metrics">'
        +'<span class="skeleton-bar"></span><span class="skeleton-bar"></span><span class="skeleton-bar"></span><span class="skeleton-bar"></span></div><span class="skeleton-bar"></span></div>').join('')
      +'</div></div>';
    const page = host.querySelector('.email-reputation');

    const tone = (key, label, iconName) => '<span class="email-reputation-tone" data-tone="'+esc(key)+'">'+icon(iconName)+'<span>'+esc(label)+'</span></span>';
    const status = key => tone(key, ...(STATUS[key] || STATUS.none));
    const threshold = metric => { const [watch, bad] = data.thresholds?.[metric] || []; return 'seuils '+limit(watch)+' / '+limit(bad); };

    function notes() {
      const lines = [];
      if (data.provider !== 'ses' || !data.ses_ready) lines.push('Les emails partent encore par le serveur actuel du site : Amazon SES ne rend compte d’aucun envoi.');
      else if (!data.events_connected) lines.push('Les événements d’Amazon SES (remises, rebonds, plaintes) ne sont pas reliés : aucun envoi n’est compté.');
      if (!lines.length) return '';
      const link = data.settings_url ? ' <a href="'+esc(data.settings_url)+'">Réglages marketing</a>' : '';
      return '<p class="email-reputation-note" role="status">'+icon('circle-info')+'<span>'+esc(lines.join(' '))+link+'</span></p>';
    }

    function metric(label, value, detail, metricTone = '') {
      return '<div class="email-reputation-metric"'+(metricTone ? ' data-tone="'+esc(metricTone)+'"' : '')+'><dt>'+esc(label)+'</dt><dd><strong>'+esc(value)+'</strong>'
        +(metricTone && metricTone !== 'none' ? '<span class="email-reputation-metric-tone">'+esc(STATUS[metricTone][0])+'</span>' : '')
        +'<small>'+esc(detail)+'</small></dd></div>';
    }

    function auth(entry) {
      const value = entry.auth;
      if (!value) return '';
      const dmarc = value.dmarc || {}, from = value.mail_from || {};
      const dmarcText = (DMARC[dmarc.state] || DMARC.unknown)+(dmarc.state === 'none' || dmarc.state === 'quarantine' || dmarc.state === 'reject' ? (dmarc.reports ? ', rapports demandés' : ', sans adresse de rapports') : '');
      const fromText = from.state === 'partial' ? (from.mx ? 'SPF d’Amazon SES manquant' : 'MX vers Amazon SES manquant') : (MAIL_FROM[from.state] || MAIL_FROM.unknown);
      const row = (label, host, text, key) => '<div><dt>'+esc(label)+'</dt><dd>'+tone(key, text, {good:'circle-check', watch:'triangle-exclamation', bad:'circle-exclamation', none:'circle-question'}[key])
        +'<code>'+esc(host)+'</code></dd></div>';
      return '<dl class="email-reputation-auth">'+row('DMARC', dmarc.host || '', dmarcText, DMARC_TONE[dmarc.state] || 'none')
        +row('Domaine de retour', from.host || '', fromText, MAIL_FROM_TONE[from.state] || 'none')+'</dl>';
    }

    function daily(entry, id) {
      if (!entry.days?.length) return '';
      return '<details class="email-reputation-days"><summary>Détail par jour</summary><div class="email-reputation-table-wrap"><table class="email-reputation-table" aria-describedby="'+id+'-title">'
        +'<thead><tr><th scope="col">Jour</th><th scope="col">Envoyés</th><th scope="col">Remis</th><th scope="col">Rebonds définitifs</th><th scope="col">Rebonds temporaires</th><th scope="col">Plaintes</th></tr></thead><tbody>'
        +entry.days.map(row => '<tr><th scope="row">'+esc(day(row.day))+'</th><td>'+count(row.sent)+'</td><td>'+count(row.delivered)+'</td><td>'+count(row.hard)+'</td><td>'+count(row.soft)+'</td><td>'+count(row.complaints)+'</td></tr>').join('')
        +'</tbody></table></div></details>';
    }

    function domain(entry, index) {
      const id = 'email-reputation-domain-'+index, totals = entry.totals || {}, rates = entry.rates || {}, tones = entry.tones || {};
      const streams = (entry.streams || []).map(stream => '<span class="badge neutral">'+esc(STREAMS[stream] || stream)+'</span>').join('') || (entry.configured ? '' : '<span class="badge neutral">Autre expéditeur</span>');
      const extra = [];
      if (totals.soft) extra.push(plural(totals.soft, 'rebond temporaire', 'rebonds temporaires'));
      if (totals.rejects) extra.push(plural(totals.rejects, 'refus d’Amazon SES', 'refus d’Amazon SES'));
      if (entry.low_volume) extra.push('Moins de '+count(data.low_volume)+' envois : taux indicatifs.');
      return '<section class="card email-reputation-domain" aria-labelledby="'+id+'-title"><header class="email-reputation-domain-head"><div class="email-reputation-domain-name">'
        +'<h3 id="'+id+'-title">'+esc(entry.domain || 'Domaine inconnu')+'</h3>'+streams+'</div>'+status(entry.status || 'none')+'</header>'
        +(totals.sent ? '<dl class="email-reputation-metrics">'
          +metric('Envoyés', count(totals.sent), 'remis et rebonds')
          +metric('Taux de remise', percent(rates.delivery, 1), plural(totals.delivered, 'remis', 'remis'))
          +metric('Rebonds définitifs', percent(rates.bounce, 1), count(totals.hard)+' · '+threshold('bounce'), tones.bounce || 'none')
          +metric('Plaintes', percent(rates.complaint, 2), count(totals.complaints)+' · '+threshold('complaint'), tones.complaint || 'none')+'</dl>'
          : '<p class="email-reputation-empty">Aucun envoi sur la période.</p>')
        +(extra.length ? '<p class="email-reputation-meta">'+esc(extra.join(' · '))+'</p>' : '')
        +auth(entry)+daily(entry, id)+'</section>';
    }

    // The DMARC aggregate reports: who sends as the domain, and whether it passes (DKIM or SPF aligned). The state and
    // counts come right after the sender, so a phone shows them before the table scrolls.
    function reports() {
      const value = data.dmarc_reports;
      if (!value) return '';
      const head = '<header class="email-reputation-domain-head"><div class="email-reputation-domain-name"><h3 id="email-reputation-dmarc-title">Rapports DMARC</h3></div>'
        +(value.messages ? '<span class="email-reputation-dmarc-rate">'+esc(percent(value.rate, 1))+' conformes</span>' : '')+'</header>';
      const open = '<section class="card email-reputation-domain email-reputation-dmarc" aria-labelledby="email-reputation-dmarc-title">'+head;
      if (!value.reports) return open+'<p class="email-reputation-empty">Aucun rapport reçu sur la période. Gmail, Yahoo, Outlook… en envoient un par jour à l’adresse de rapports du DMARC.</p></section>';
      const meta = [plural(value.reports, 'rapport', 'rapports')+' de '+plural(value.reporters, 'fournisseur', 'fournisseurs'), plural(value.messages, 'message', 'messages')];
      if (value.last) meta.push('dernier le '+day(value.last).toLowerCase());
      const rows = (value.sources || []).map(source => '<tr><th scope="row"><span class="email-reputation-source">'+esc(source.from)+'</span><small>'+esc(plural(source.ips, 'adresse IP', 'adresses IP'))+'</small></th>'
        +'<td class="is-text">'+tone(source.status, ...(SOURCE[source.status] || SOURCE.bad))+'</td><td>'+count(source.messages)+'</td><td>'+count(source.failed)+'</td>'
        +'<td class="is-text">'+esc(source.dkim || '—')+'</td><td class="is-text">'+esc(source.spf || '—')+'</td></tr>').join('');
      return open+'<p class="email-reputation-meta">'+esc(meta.join(' · '))+'</p>'
        +'<div class="email-reputation-table-wrap"><table class="email-reputation-table email-reputation-sources" aria-labelledby="email-reputation-dmarc-title">'
        +'<thead><tr><th scope="col">Expéditeur</th><th scope="col" class="is-text">État</th><th scope="col">Messages</th><th scope="col">Échecs</th>'
        +'<th scope="col" class="is-text">Signé par (DKIM)</th><th scope="col" class="is-text">Envoyé par (SPF)</th></tr></thead><tbody>'+rows+'</tbody></table></div>'
        +(value.more ? '<p class="email-reputation-meta">'+esc(plural(value.more, 'autre expéditeur non affiché', 'autres expéditeurs non affichés'))+'.</p>' : '')+'</section>';
    }

    function render() {
      releaseSegments?.();
      const periods = (data.periods || [7, 30, 90]).map(value => [String(value), value+' jours']);
      const domains = data.domains || [];
      const tools = '<div class="email-reputation-tools page-toolbar">'+(segments()?.html('Période', periods, String(days), {className:'email-reputation-period'}) || '')
        +(domains.some(entry => entry.auth) ? '<button type="button" class="button" data-reputation-recheck'+(busy ? ' disabled' : '')+'>'+icon('rotate-right')+'<span>'+(busy === 'recheck' ? 'Vérification…' : 'Revérifier le DNS')+'</span></button>' : '')+'</div>';
      const failure = error ? '<p class="email-reputation-error" role="alert">'+icon('circle-exclamation')+'<span>'+esc(error)+'</span>'
        +'<button type="button" class="text-button" data-reputation-retry>Réessayer</button></p>' : '';
      const body = domains.length ? domains.map(domain).join('')
        : '<section class="card email-reputation-domain"><p class="email-reputation-empty">Aucun domaine d’envoi : renseignez les adresses d’expédition des deux flux'
          +(data.settings_url ? ' dans <a href="'+esc(data.settings_url)+'">Réglages marketing</a>.' : ' dans Réglages marketing.')+'</p></section>';
      const help = '<details class="email-reputation-help"><summary>Calcul des taux</summary><ul>'
        +'<li>Envoyés : messages remis ou rebondis sur la période, une fois par destinataire.</li>'
        +'<li>Taux de remise : remis ÷ envoyés. Rebonds définitifs : rebonds définitifs ÷ envoyés ; les rebonds temporaires sont comptés à part.</li>'
        +'<li>Plaintes : plaintes (signalé comme spam) ÷ remis.</li>'
        +'<li>Seuils : les campagnes email se mettent en pause au-delà de 2 % de rebonds ou 0,1 % de plaintes sur 7 jours (dès 100 emails) ; Amazon SES examine un compte dès 5 % de rebonds ; Gmail et Yahoo exigent moins de 0,3 % de plaintes.</li>'
        +'<li>Sans envoi, un taux s’affiche « — ».</li>'
        +'<li>Rapports DMARC : chaque jour, Gmail, Yahoo, Outlook… disent combien de messages au nom du domaine ils ont reçus de chaque expéditeur. Conforme : signature DKIM ou SPF réussie au nom du domaine de l’expéditeur. Un échec vient d’un outil à configurer, d’un transfert ou d’une usurpation.</li></ul></details>';
      page.innerHTML = tools+notes()+failure+body+reports()+help;
      page.toggleAttribute('aria-busy', busy !== '');
      releaseSegments = segments()?.mount(page) || null;
    }

    async function load(next = days, recheck = false) {
      controller?.abort();
      controller = new AbortController();
      const signal = controller.signal, previous = days;
      // The period chosen shows at once; a failure puts the previous one back.
      days = next; busy = recheck ? 'recheck' : 'load'; error = '';
      if (data) render();
      try {
        const result = await request({operation:'read', days:String(next), ...(recheck ? {recheck:'1'} : {})}, signal);
        if (signal.aborted || destroyed) return;
        data = result; days = Number(result.days) || next; busy = '';
        render();
        if (recheck) notice('DNS vérifié.');
      } catch (failure) {
        if (failure.name === 'AbortError' || signal.aborted || destroyed) return;
        busy = ''; days = previous;
        if (!data) throw failure;
        error = failure.message;
        render();
      }
    }

    const onSegment = event => { if (event.target.closest('.email-reputation-period')) void load(Number(event.detail.value)); };
    const onClick = event => {
      if (event.target.closest('[data-reputation-recheck]') && !busy) void load(days, true);
      else if (event.target.closest('[data-reputation-retry]')) void load(days);
    };
    host.addEventListener('segmentchange', onSegment);
    host.addEventListener('click', onClick);

    const ready = load(days);
    return {ready, destroy() {
      destroyed = true; controller?.abort(); releaseSegments?.();
      host.removeEventListener('segmentchange', onSegment); host.removeEventListener('click', onClick);
    }};
  }

  window.TriplanNextEmailReputation = {mount};
})();
