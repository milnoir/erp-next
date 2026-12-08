/* Contact record « Consentements marketing » (#960): the consent register for the contact's addresses, read-only.
   Each email address and WhatsApp number shows its consent, topics, origin and date, and why marketing is blocked
   (suppression list, blacklist); then the suppression list entries and the history with its proofs. The data comes
   with the contact history read (get_single_contact_tables, `consents`); the « Consentement marketing » switch of
   the Segmentation card stays the team's way to record a consent or a withdrawal for the main email address. */
(() => {
  'use strict';
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon = (name, family='solid') => '<i class="fa-'+family+' fa-'+name+'" aria-hidden="true"></i>';
  const day = value => { const date = new Date(value); return value && !Number.isNaN(date.getTime()) ? date.toLocaleDateString('fr-FR', {day:'2-digit', month:'2-digit', year:'numeric'}) : ''; };
  const CHANNEL = {email:icon('envelope'), whatsapp:icon('whatsapp', 'brands')};
  const STATUS = {granted:'badge', withdrawn:'badge is-danger', none:'badge neutral'};
  const meta = parts => parts.filter(Boolean).map(esc).join(' · ');

  function mount(host, initial, options={}) {
    let record = initial, historyOpen = false, markup = '';
    host.classList.add('consent-card');

    function address(item) {
      const status = STATUS[item.status] || STATUS.none;
      return '<li class="consent-address"><div class="consent-address-head"><span class="consent-channel">'+(CHANNEL[item.channel] || '')
        +'<span><strong>'+esc(item.channel_label)+'</strong><small>'+esc(item.address)+'</small></span></span>'
        +'<span class="'+status+'">'+esc(item.status_label)+'</span></div>'
        +(item.status !== 'none' ? '<p class="consent-meta">'+meta([item.topics?.join(', '), item.source_label, day(item.at)])+'</p>' : '')
        +(item.blocked_label ? '<p class="consent-blocked">'+icon('triangle-exclamation')+'<span>Envois marketing bloqués : '+esc(item.blocked_label)+'</span></p>' : '')
        +'</li>';
    }

    function entry(item) {
      return '<li><time datetime="'+esc(item.at)+'">'+esc(day(item.at))+'</time><span><strong>'+esc(item.label)+(item.reason_label ? ' · '+esc(item.reason_label) : '')+'</strong>'
        +'<small>'+meta([item.channel_label+' '+item.address, item.topics?.length && item.action !== 'withdrawn' ? item.topics.join(', ') : '', item.source_label, item.proof, item.by ? 'par '+item.by : ''])
        +(item.lead_id ? ' · <button type="button" class="consent-lead" data-consent-lead="'+Number(item.lead_id)+'">Réservation #'+Number(item.lead_id)+'</button>' : '')+'</small></span></li>';
    }

    function render() {
      const data = record.consents;
      host.hidden = !data || typeof data !== 'object';
      if (host.hidden) return;
      const addresses = Array.isArray(data.addresses) ? data.addresses : [], suppressions = Array.isArray(data.suppressions) ? data.suppressions : [];
      const history = Array.isArray(data.history) ? data.history : [];
      const next = '<div class="card-heading"><h3>Consentements marketing</h3></div>'
        +(addresses.length ? '<ul class="consent-addresses">'+addresses.map(address).join('')+'</ul>' : '<p class="field-hint">Aucune adresse email ni numéro WhatsApp.</p>')
        +(suppressions.length ? '<h4 class="consent-subtitle">Liste de suppression</h4><ul class="consent-suppressions">'
          +suppressions.map(item => '<li><strong>'+esc(item.label)+'</strong><small>'+meta([item.channel_label+' '+item.address, item.source_label, item.detail, day(item.at)])+'</small></li>').join('')+'</ul>' : '')
        +(history.length ? '<details class="consent-history" data-consent-history><summary>Historique ('+history.length+')</summary><ol>'+history.map(entry).join('')+'</ol></details>'
          : '<p class="field-hint">Aucun consentement enregistré.</p>');
      // Each history read answers again: redraw only when something changed, so an open history keeps its scroll.
      if (next === markup) return;
      markup = next; host.innerHTML = next;
      const details = host.querySelector('[data-consent-history]');
      if (details) details.open = historyOpen;
    }

    host.addEventListener('toggle', event => { if (event.target.matches?.('[data-consent-history]')) historyOpen = event.target.open; }, true);
    host.addEventListener('click', event => {
      const lead = event.target.closest('[data-consent-lead]');
      if (lead && options.openLead) options.openLead(Number(lead.dataset.consentLead));
    });
    render();
    return {
      // A record re-read after a save carries no consents: keep the last ones until the history answers.
      sync(next) { record = next.consents === undefined ? {...next, consents:record.consents} : next; render(); },
      busy: () => false,
      hasDraft: () => false,
      destroy() { return true; },
    };
  }
  window.TriplanNextContactConsent = {mount};
})();
